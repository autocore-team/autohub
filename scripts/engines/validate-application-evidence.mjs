import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readSourceData } from './lib.mjs';
import { isPublicOilRecord, loadCanonical } from '../oil/validate.mjs';

export function hasCompleteCoverage(entry, oil) {
  const application = oil.applicationEvidence;
  const variants = application?.applications;
  const refs = application?.evidenceRefs;
  const supportedRefs = Array.isArray(refs) && refs.length > 0 && refs.every(ref => {
    const source = oil.sources.find(item => item.id === ref.sourceId);
    return source?.provenanceStatus === 'confirmed'
      && source.locators?.some(locator => locator.id === ref.locatorId && locator.excerpt);
  });
  const declarations = entry.configurationEvidence;
  return !(application?.state !== 'confirmed' || application?.review?.exhaustive !== true
          || !supportedRefs || !Array.isArray(variants) || !variants.length
          || !Array.isArray(declarations) || variants.some(variant =>
            !declarations.some(item => item.code === variant.code && item.trim === variant.trim
              && item.driveType === variant.driveType && item.transmission === variant.transmission
              && entry.evidence.some(source => source.url === item.sourceUrl && source.locator === item.locator && source.scope.trim === variant.trim && source.scope.drive === variant.driveType && source.scope.transmission === variant.transmission && source.scope.modelCode === variant.code))));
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
      if (!hasCompleteCoverage(entry, oil)) {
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
