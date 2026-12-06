import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { readSourceData } from './lib.mjs';
import { isPublicOilRecord, loadCanonical } from '../oil/validate.mjs';

function includesToken(text, token) {
  return new RegExp('(^|[^A-Za-z0-9])' + token.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&') + '($|[^A-Za-z0-9])', 'i').test(text || '');
}

function supportsTransmission(excerpt, code) {
  const match = /^(\d+)(AT|MT)$/.exec(code || '');
  if (!match) return false;
  const speeds = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const described = /\b([a-z]+|\d+)-speed\b/i.exec(excerpt || '');
  if (!described) return false;
  const count = speeds[described[1].toLowerCase()] ?? Number(described[1]);
  const kind = match[2] === 'AT' ? /\bautomatic\b/i : /\bmanual\b/i;
  return count === Number(match[1]) && kind.test(excerpt);
}

// Some manufacturers publish grades as a pricing table and describe the common
// powertrain separately. Only the gasoline V6 column belongs to this path.
function supportsGasTable(entry, matches) {
  const { vehicle: v, evidence, coverageReview: review, configurations } = entry;
  if (!Array.isArray(evidence) || new Set(evidence.filter(item => item.id).map(item => item.id)).size !== evidence.filter(item => item.id).length) return false;
  const source = evidence.find(item => item.id === review.sourceId);
  const toyota = item => matches(item) && new URL(item.url).hostname === 'pressroom.toyota.com'
    && item.scope.powertrain === 'gasoline V6';
  if (!toyota(source) || source.excerpt !== review.excerpt || !review.locator ||
      !/V6 gasoline/i.test(review.excerpt) || !review.excerpt.includes(`${v.model} Gas | ${v.model} Hybrid`)) return false;
  const rows = [...review.excerpt.matchAll(/^([A-Za-z][A-Za-z ]*?)\s*\|\s*\$[\d,]+\s*\|[^\n]*$/gm)].map(match => match[1].trim());
  if (!rows.length || new Set(rows).size !== rows.length || rows.some(trim => /hybrid/i.test(trim))) return false;
  if (!Array.isArray(review.expected) || !Array.isArray(configurations) || rows.length !== review.expected.length || rows.length !== configurations.length) return false;
  const expected = review.expected.map(item => JSON.stringify([item.trim, item.driveType]));
  const actual = configurations.map(item => JSON.stringify([item.trim, item.driveType]));
  if (new Set(expected).size !== rows.length || new Set(actual).size !== rows.length ||
      rows.some(trim => !review.expected.some(item => item.trim === trim && item.driveType === '2WD')) ||
      expected.some(key => !actual.includes(key))) return false;
  return configurations.every(item => {
    const power = evidence.find(candidate => candidate.id === item.identitySourceId);
    const transmission = evidence.find(candidate => candidate.id === item.transmissionSourceId);
    const drive = evidence.find(candidate => candidate.id === item.driveSourceId);
    const modelV6 = new RegExp('\\b' + v.model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+V6\\b', 'i');
    const v6Model = new RegExp('\\bV6-powered\\s+' + v.model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
    return toyota(power) && toyota(transmission) && toyota(drive) && item.driveType === '2WD'
      && item.code === v.engineCode && power.scope.trim === 'all gasoline V6' && transmission.scope.trim === 'all gasoline V6' && drive.scope.trim === 'all gasoline V6'
      && modelV6.test(power.excerpt || '') && new RegExp('Gasoline Engine\\s*\\|\\s*Type/Displacement\\s*\\|\\s*' + v.engineCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(power.excerpt || '')
      && modelV6.test(transmission.excerpt || '') && transmission.scope.transmission === item.transmission
      && /Transaxle\s*\|\s*Type\s*\|\s*6-speed AT\b/i.test(transmission.excerpt || '') && item.transmission === '6AT'
      && drive.scope.drive === '2WD' && v6Model.test(drive.excerpt || '')
      && /\bfront-wheel-drive\b/i.test(drive.excerpt || '');
  });
}

export function hasCompleteCoverage(entry) {
  const sources = entry.evidence || [];
  const review = entry.coverageReview;
  const v = entry.vehicle || {};
  const source = sources.find(item => item.id === review?.sourceId);
  const matches = item => item?.scope && item.scope.model === v.model
    && item.scope.engineCode === v.engineCode && item.scope.market === v.market
    && item.scope.years === String(v.modelYear) && item.locator && URL.canParse(item.url)
    && includesToken(item.locator + ' ' + item.url, String(v.modelYear))
    && new URL(item.url).protocol === 'https:';
  if (review?.format === 'gasolineV6Table') return supportsGasTable(entry, matches);
  if (!matches(source) || new URL(source.url).hostname !== 'pressroom.toyota.com' || !review?.locator || !review.excerpt || source.excerpt !== review.excerpt) return false;
  if (!Array.isArray(review.expected) || !review.expected.length) return false;
  let documentedTrims;
  if (review.format === 'modelDriveTable') {
    const model = v.model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const row = new RegExp('^' + model + '\\s+([A-Za-z0-9]+)\\s+4X([24])\\s+V6$', 'i');
    const pairs = review.excerpt.split(/\r?\n/).map(line => row.exec(line.trim())).filter(Boolean)
      .map(match => JSON.stringify([match[1].toUpperCase(), match[2] === '2' ? '2WD' : '4WD']));
    const expectedPairs = review.expected.map(item => JSON.stringify([String(item.trim).toUpperCase(), item.driveType]));
    if (!pairs.length || new Set(pairs).size !== pairs.length || pairs.length !== expectedPairs.length ||
        expectedPairs.some(pair => !pairs.includes(pair))) return false;
    documentedTrims = [...new Set(review.expected.map(item => item.trim))].sort();
  } else {
    const gradeClause = review.excerpt.match(/V6 on ([A-Za-z]+) and ([A-Za-z]+)/i)
      || review.excerpt.match(/available in ([A-Za-z]+), ([A-Za-z]+) and ([A-Za-z]+) grades/i);
    if (!gradeClause) return false;
    documentedTrims = gradeClause.slice(1).sort();
  }
  const expectedTrims = [...new Set((review.expected || []).map(item => item.trim))].sort();
  if (JSON.stringify(documentedTrims) !== JSON.stringify(expectedTrims)) return false;
  if (/front-wheel drive.*all-wheel drive/i.test(review.excerpt)) {
    for (const trim of documentedTrims) {
      if (!['2WD', '4WD'].every(drive => review.expected.some(item => item.trim === trim && item.driveType === drive))) return false;
    }
  }
  const variants = entry.configurations;
  const expected = review.expected;
  if (!Array.isArray(expected) || !expected.length || !Array.isArray(variants) || variants.length !== expected.length) return false;
  const key = item => JSON.stringify([item.trim, item.driveType]);
  if (new Set(expected.map(key)).size !== expected.length || new Set(variants.map(key)).size !== variants.length) return false;
  if (expected.some(item => !includesToken(review.excerpt, item.trim)) || expected.some(item => !variants.some(variant => key(variant) === key(item)))) return false;
  const identities = variants.map(item => JSON.stringify([item.code, item.trim, item.driveType, item.transmission]));
  if (new Set(identities).size !== variants.length) return false;
  return variants.every(item => {
    const identity = sources.find(candidate => candidate.id === item.identitySourceId);
    const transmission = sources.find(candidate => candidate.id === item.transmissionSourceId);
    const trims = String(identity?.scope?.trim || '').split('/');
    const excerptTrim = item.trim === 'Limited' ? 'Ltd' : item.trim;
    return matches(identity) && matches(transmission) && new URL(identity.url).hostname === 'www.nicb.org' && new URL(transmission.url).hostname === 'pressroom.toyota.com' && trims.includes(item.trim)
      && identity.scope.modelCode === item.code && identity.scope.drive === item.driveType
      && includesToken(identity.excerpt, item.code) && includesToken(identity.excerpt, v.engineCode)
      && includesToken(identity.excerpt, item.driveType) && includesToken(identity.excerpt, excerptTrim)
      && String(transmission.scope.trim || '').split('/').includes(item.trim)
      && transmission.scope.transmission === item.transmission
      && supportsTransmission(transmission.excerpt, item.transmission);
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
