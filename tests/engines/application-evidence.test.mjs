import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSourceData } from '../../scripts/engines/lib.mjs';
import { loadCanonical } from '../../scripts/oil/validate.mjs';
import { validateApplicationEvidence, hasCompleteCoverage } from '../../scripts/engines/validate-application-evidence.mjs';
import links from '../../data/engine-oil-links.js';
import publicOil from '../../oil-data.js';

const entries = JSON.parse(readFileSync(new URL('../../data/engine-oil-application-evidence.json', import.meta.url), 'utf8'));
const engines = new Map(readSourceData().records.map(record => [record.id, record]));
const oils = new Map(loadCanonical().records.map(record => [record.id, record]));
const validate = values => validateApplicationEvidence(values, engines, oils);
assert.deepEqual(validate(entries), []);
assert.equal(entries.length, 2);
assert.ok(entries.every(entry => entry.coverage === 'partial' && !links.some(link => link.oilId === entry.oilId)));
assert.equal(engines.get('toyota-2gr-fe').verification.status, 'legacyPending');
assert.equal(links.length, 15);
assert.equal(publicOil.records.filter(record => record.status !== 'legacyPending').length, 131);
for (const [field, value] of [['engineCode', 'BAD'], ['model', 'Sienna'], ['modelYear', 2014], ['market', 'CA']]) {
  const edited = structuredClone(entries);
  edited[0].vehicle[field] = value;
  assert.ok(validate(edited).length, field + ' must be rejected');
}
for (const field of ['engineId', 'oilId']) {
  const edited = structuredClone(entries);
  edited[0][field] = 'missing';
  assert.ok(validate(edited).length, field + ' must be rejected');
}
assert.ok(validate([...entries, entries[0]]).some(error => error.includes('duplicate')));
const flipped = structuredClone(entries);
flipped[0].coverage = 'complete';
assert.ok(validate(flipped).some(error => error.includes('exhaustive')));
const fake = structuredClone(flipped);
fake[0].configurationEvidence = [{ code: 'fake', trim: 'fake', driveType: '2WD', transmission: '6AT', sourceUrl: fake[0].evidence[0].url, locator: fake[0].evidence[0].locator }];
assert.ok(validate(fake).some(error => error.includes('exhaustive')));
console.log('PASS partial registry, identity, IDs, duplicate pairs and unsupported full coverage');
const syntheticOil = structuredClone(oils.get(entries[0].oilId));
const variant = { code: 'TEST1', trim: 'SE', driveType: '2WD', transmission: '6AT' };
syntheticOil.applicationEvidence = { state: 'confirmed', review: { exhaustive: true }, applications: [variant], evidenceRefs: [{ sourceId: 'enumeration', locatorId: 'all-configurations' }] };
syntheticOil.sources.push({ id: 'enumeration', provenanceStatus: 'confirmed', locators: [{ id: 'all-configurations', excerpt: 'Complete test configuration set.' }] });
const syntheticOils = new Map(oils).set(syntheticOil.id, syntheticOil);
const complete = structuredClone(flipped[0]);
complete.evidence.push({ url: 'https://example.com/spec#page=1', locator: 'TEST1 row', scope: { model: 'Camry', years: '2013', engineCode: '2GR-FE', market: 'US', trim: 'SE', drive: '2WD', transmission: '6AT', modelCode: 'TEST1' } });
complete.configurationEvidence = [{ ...variant, sourceUrl: 'https://example.com/spec#page=1', locator: 'TEST1 row' }];
assert.equal(hasCompleteCoverage(complete, syntheticOil), true);
syntheticOil.applicationEvidence.applications.push({ code: 'TEST2', trim: 'XLE', driveType: '2WD', transmission: '6AT' });
assert.equal(hasCompleteCoverage(complete, syntheticOil), false);
console.log('PASS exhaustive configuration requires coverage of every variant');
