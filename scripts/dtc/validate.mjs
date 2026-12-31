import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkShape } from './schema-check.mjs';

const data = new URL('../../data/dtc/', import.meta.url);
const readJson = url => JSON.parse(readFileSync(url, 'utf8'));
const schema = readJson(new URL('schema.json', data));
const vehicleKeys = ['make', 'model', 'market', 'module', 'years'];
const optionalScopeKeys = ['generation', 'engine', 'trim', 'transmission', 'vinRule'];
const checkKinds = ['preliminaryCheck', 'measurement', 'replacementGuard', 'diyLimit'];
const categories = { P: 'powertrain', B: 'body', C: 'chassis', U: 'network' };

export function loadCatalog() {
  const recordDirectory = new URL('records/', data);
  const files = readdirSync(recordDirectory).filter(file => file.endsWith('.json')).sort();
  return {
    schemaVersion: 1,
    sources: readJson(new URL('sources.json', data)),
    records: files.flatMap(file => {
      const records = readJson(new URL(file, recordDirectory));
      if (!Array.isArray(records)) throw new Error(file + ': expected a record array');
      return records;
    })
  };
}

function isDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function translationFingerprint(text, locale) {
  const { en: source, [locale]: translation } = text;
  return createHash('sha256')
    .update(JSON.stringify([source.title, source.explanation, translation.title, translation.explanation]))
    .digest('hex');
}

export function isTranslationReviewed(definition, locale) {
  const review = definition.translationReviews?.[locale];
  return Boolean(review && definition.text[locale] && isDate(review.reviewedOn)
    && review.fingerprint === translationFingerprint(definition.text, locale));
}

function checkScope(scope, fail) {
  if (scope.kind === 'standard') {
    if (Object.keys(scope).length !== 1) fail('standard scope cannot include vehicle restrictions');
    return;
  }
  for (const key of vehicleKeys) {
    if (!Object.hasOwn(scope, key)) fail('vehicle scope needs ' + key);
  }
  if (scope.years && scope.years.from > scope.years.to) fail('model year range is reversed');
}

function containsScope(coverage, claim) {
  if (coverage.kind === 'standard') return true;
  return claim.kind === 'vehicle'
    && vehicleKeys.filter(key => key !== 'years').every(key => coverage[key] === claim[key])
    && coverage.years && claim.years
    && coverage.years.from <= claim.years.from && coverage.years.to >= claim.years.to
    && optionalScopeKeys.every(key => !Object.hasOwn(coverage, key) || coverage[key] === claim[key]);
}

function scopeKey(scope) {
  if (scope.kind === 'standard') return 'standard';
  return JSON.stringify([
    ...vehicleKeys.filter(key => key !== 'years').map(key => scope[key]),
    scope.years?.from, scope.years?.to, ...optionalScopeKeys.map(key => scope[key])
  ]);
}

function indexIds(items, label, errors) {
  const result = new Map();
  for (const item of items) {
    if (result.has(item.id)) errors.push(label + ': duplicate ID ' + item.id);
    result.set(item.id, item);
  }
  return result;
}

function documentKey(source) {
  return JSON.stringify([source.publisher.toLowerCase(), source.documentNumber.toLowerCase()]);
}

function publicationDate({ publishedOn }) {
  return publishedOn?.length === 7 ? publishedOn + '-01' : publishedOn;
}

function checkSources(sources, errors) {
  const sourceIndex = indexIds(sources, 'sources', errors);
  const latest = new Map();
  const locators = new Map();
  for (const source of sources) {
    const key = documentKey(source);
    const fail = message => errors.push(source.id + ': ' + message);
    const published = publicationDate(source);
    if (published && (!latest.has(key) || latest.get(key) < published)) latest.set(key, published);
    if (!isDate(source.checkedOn) || (published !== null && (!isDate(published) || source.checkedOn < published))) {
      fail('invalid publication or source check date');
    }
    try {
      const url = new URL(source.url);
      if (url.protocol !== 'https:' || url.username || url.password) fail('invalid public source URL');
    } catch {
      fail('invalid public source URL');
    }
    const sourceLocators = indexIds(source.locators, source.id + ' locators', errors);
    for (const locator of sourceLocators.values()) {
      const label = source.id + '#' + locator.id;
      checkScope(locator.scope, message => errors.push(label + ': ' + message));
      if (locator.supports.includes('definition') && locator.dtcKeys.length !== 1) {
        errors.push(label + ': definition locator must identify exactly one DTC');
      }
      locators.set(label, { source, locator });
    }
  }
  for (const source of sources) {
    const published = publicationDate(source);
    if (!source.supersededBy) {
      if (published && published < latest.get(documentKey(source))) {
        errors.push(source.id + ': a newer registered edition requires supersededBy');
      }
      continue;
    }
    const replacement = sourceIndex.get(source.supersededBy);
    if (!replacement || documentKey(replacement) !== documentKey(source)
      || !published || !publicationDate(replacement) || publicationDate(replacement) <= published) {
      errors.push(source.id + ': replacement must be a registered newer edition of the same document');
    }
  }
  return locators;
}

function checkEvidence(entry, kind, scope, dtcKey, locators, fail) {
  const { status, checkedOn } = entry.verification;
  if (checkedOn && !isDate(checkedOn)) fail('invalid verification date');
  if (status === 'verified' && !checkedOn) fail('verified content needs a verification date');
  if (status === 'verified' && !entry.evidence.length) fail('verified content needs evidence');
  for (const ref of entry.evidence) {
    const citation = locators.get(ref);
    if (!citation) {
      fail('unknown evidence locator ' + ref);
      continue;
    }
    const { source, locator } = citation;
    if (!locator.supports.includes(kind) || !locator.dtcKeys.includes(dtcKey)) {
      fail(ref + ' does not support this claim type and DTC');
    }
    if (!containsScope(locator.scope, scope)) fail(ref + ' does not cover the claimed scope');
    if (kind === 'procedure' && locator.scope.kind !== 'vehicle') {
      fail(ref + ' is not vehicle-scoped evidence for a procedure');
    }
    if (status === 'verified' && source.supersededBy && kind !== 'definition') {
      fail(ref + ' is a superseded edition');
    }
    const earliest = publicationDate(source);
    if (earliest && checkedOn && checkedOn < earliest) fail(ref + ' postdates the verification');
  }
}

function checkLevel(record, claims, fail) {
  if (record.publication !== 'eligible') return;
  if (record.definition.verification.status !== 'verified') fail('eligible definition must be verified');
  if (claims.some(claim => claim.verification.status !== 'verified')) {
    fail('eligible record contains unverified claims or procedures');
  }
  const kinds = new Set(claims.map(claim => claim.kind));
  if (record.contentLevel === 'basic' && claims.length) fail('basic content is definition only');
  if (record.contentLevel !== 'vehicleSpecific' && kinds.has('procedure')) {
    fail('procedure requires vehicleSpecific content');
  }
  if (record.contentLevel === 'extended'
    && (!kinds.has('symptom') || !kinds.has('possibleCause') || !kinds.has('preliminaryCheck'))) {
    fail('extended content needs a symptom, a possible cause and a preliminary check');
  }
  if (record.contentLevel === 'vehicleSpecific' && !kinds.has('procedure')) {
    fail('vehicleSpecific content needs a procedure');
  }
}

export function validateCatalog(catalog) {
  const errors = checkShape(catalog, schema);
  if (errors.length) return errors;
  const records = indexIds(catalog.records, 'records', errors);
  const locators = checkSources(catalog.sources, errors);
  const identities = new Set();
  for (const record of catalog.records) {
    const fail = message => errors.push(record.id + ': ' + message);
    const dtcKey = record.namespace + ':' + record.code;
    const identity = dtcKey + ' ' + scopeKey(record.scope);
    if (identities.has(identity)) fail('duplicate code, namespace and scope');
    identities.add(identity);
    checkScope(record.scope, fail);
    if (record.namespace === 'obd2') {
      if (!/^[PBCU][0-3][0-9A-F]{3}$/.test(record.code)) fail('invalid standard OBD-II code');
      else if (categories[record.code[0]] !== record.category) fail('category disagrees with OBD-II code');
      if (record.scope.kind !== 'standard') fail('standard definitions use standard scope');
    } else if (record.scope.kind !== 'vehicle' || record.namespace.split(':')[1] !== record.scope.make) {
      fail('OEM and legacy definitions require a vehicle scope for their namespace make');
    }
    for (const target of record.relatedRecordIds ?? []) {
      if (target === record.id || !records.has(target)) fail('invalid related record ' + target);
    }
    for (const locale of Object.keys(record.definition.translationReviews ?? {})) {
      if (!isTranslationReviewed(record.definition, locale)) {
        fail('missing or stale translation review for ' + locale);
      }
    }
    checkEvidence(record.definition, 'definition', record.scope, dtcKey, locators, fail);
    const { saeReference, evidence } = record.definition;
    if (saeReference) {
      const citation = locators.get(saeReference);
      if (record.category !== 'chassis' || record.scope.kind !== 'standard'
        || !evidence.includes(saeReference) || citation?.locator.confirmation !== 'full'
        || citation.source.supersededBy) {
        fail('SAE label needs a current, fully confirming standard Chassis citation');
      }
    }
    if (record.publication === 'eligible' && evidence.length
      && !evidence.some(ref => locators.has(ref) && locators.get(ref).locator.confirmation !== 'partial')) {
      fail('partial citations alone cannot establish a public definition');
    }
    const claims = record.claims ?? [];
    const checks = record.checkBeforeYouReplace ?? [];
    const allClaims = [...claims, ...checks];
    indexIds(allClaims, record.id + ' claims', errors);
    if (claims.some(claim => checkKinds.includes(claim.kind))
      || checks.some(claim => !checkKinds.includes(claim.kind))) {
      fail('preliminary checks, measurements, replacement guards and DIY limits belong in checkBeforeYouReplace');
    }
    for (const claim of allClaims) {
      const claimFail = message => fail(claim.id + ': ' + message);
      checkScope(claim.scope, claimFail);
      if (!containsScope(record.scope, claim.scope)) claimFail('claim exceeds record scope');
      if (claim.kind === 'procedure' && claim.scope.kind !== 'vehicle') {
        claimFail('procedure requires an exact vehicle scope');
      }
      checkEvidence(claim, claim.kind, claim.scope, dtcKey, locators, claimFail);
    }
    checkLevel(record, allClaims, fail);
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const catalog = loadCatalog();
    const errors = validateCatalog(catalog);
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('DTC validation passed (' + catalog.records.length + ' records, '
      + catalog.sources.length + ' source editions).');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
