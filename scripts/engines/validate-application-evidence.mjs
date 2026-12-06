import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readSourceData } from './lib.mjs';
import { isPublicOilRecord, loadCanonical } from '../oil/validate.mjs';

export function hasCompleteCoverage(entry) {
  const review = entry.coverageReview;
  const sources = entry.evidence || [];
  const source = sources.find(item => item.id === review?.sourceId);
  const v = entry.vehicle || {};
  if (v.make !== 'Toyota' || v.model !== 'Camry' || v.modelYear !== 2013 || v.market !== 'US' || v.engineCode !== '2GR-FE') return false;
  const matchesVehicle = item => item?.scope && item.scope.model === v.model
    && item.scope.engineCode === v.engineCode && item.scope.market === v.market
    && item.scope.years === String(v.modelYear);
  if (!matchesVehicle(source) || source.url !== 'https://pressroom.toyota.com/2013-toyota-camry-hybrid-interior-enhancements/'
      || !review.locator || !/four-cylinder engine on L and LE and a choice of four-cylinder or V6 on SE and XLE/i.test(review.excerpt || '')) return false;

  const variants = entry.configurations;
  if (!Array.isArray(variants) || variants.length !== 2) return false;
  const identities = variants.map(item => JSON.stringify([item.code, item.trim, item.driveType, item.transmission]));
  if (new Set(identities).size !== variants.length) return false;
  if (variants.map(item => item.trim).sort().join('/') !== 'SE/XLE') return false;

  return variants.every(item => {
    const identity = sources.find(candidate => candidate.id === item.identitySourceId);
    const transmission = sources.find(candidate => candidate.id === item.transmissionSourceId);
    return item.code === 'BK1FK' && item.driveType === '2WD' && item.transmission === '6AT'
      && matchesVehicle(identity) && matchesVehicle(transmission)
      && identity.url === 'https://www.nicb.org/media/2363/download#page=75'
      && /2WD SE\/XLE 2GR-FE 3\.5L V6 7 BK1FK BK1FK/i.test(identity.excerpt || '')
      && identity.scope.modelCode === item.code && identity.scope.drive === item.driveType
      && String(identity.scope.trim || '').split('/').includes(item.trim)
      && transmission.url === source.url && String(transmission.scope.trim || '').split('/').includes(item.trim)
      && transmission.scope.transmission === item.transmission
      && /gas-engine LE, XLE and SE models come equipped exclusively with a six-speed automatic transmission/i.test(transmission.excerpt || '');
  });
}

export function validateApplicationEvidence(entries, engines, oils) {
  const errors = [];
  const pairs = new Set();
  for (const [index, entry] of entries.entries()) {
    const label = 'entry ' + index;
    const engine = engines.get(entry.engineId);
    const oil = oils.get(entry.oilId);
    const pair = JSON.stringify([entry.engineId, entry.oilId]);
    if (pairs.has(pair)) errors.push(label + ': duplicate pair');
    pairs.add(pair);
    if (!engine || !oil || !isPublicOilRecord(oil)) {
      errors.push(label + ': missing engine or published oil ID');
      continue;
    }
    const v = entry.vehicle || {};
    if (!String(engine.maker).split('/').map(name => name.trim()).includes(v.make) || v.make !== oil.make || v.model !== oil.model || v.engineCode !== oil.engineCode
        || v.engineCode !== engine.code || oil.productionYears.from !== v.modelYear
        || oil.productionYears.to !== v.modelYear || oil.market.length !== 1 || oil.market[0] !== v.market) {
      errors.push(label + ': vehicle identity does not match canonical records');
    }
    if (!Array.isArray(entry.evidence) || !entry.evidence.length || entry.evidence.some(source => {
      const s = source.scope || {};
      return !URL.canParse(source.url) || new URL(source.url).protocol !== 'https:' || !source.locator
        || s.model !== v.model || s.engineCode !== v.engineCode || s.market !== v.market
        || !/^\d{4}(?:–\d{4})?$/.test(s.years || '') || v.modelYear < Number(s.years.slice(0, 4)) || v.modelYear > Number(s.years.slice(-4)) || !s.drive || !s.transmission || !s.trim;
    })) errors.push(label + ': missing or inconsistent source scope');
    if (!['partial', 'complete'].includes(entry.coverage)) errors.push(label + ': invalid coverage');
    if (entry.coverage === 'complete') {
      // Only a canonically reviewed, source-backed exhaustive set can establish the universe.
      if (!hasCompleteCoverage(entry)) {
        errors.push(label + ': complete coverage requires a source-backed exhaustive configuration set and evidence for every configuration');
      }
    }
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const entries = JSON.parse(readFileSync(new URL('../../data/engine-oil-application-evidence.json', import.meta.url), 'utf8'));
  const engines = new Map(readSourceData().records.map(record => [record.id, record]));
  const oils = new Map(loadCanonical().records.map(record => [record.id, record]));
  const errors = validateApplicationEvidence(entries, engines, oils);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log('Engine oil application evidence validation passed.');
}
