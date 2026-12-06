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
const camry = entries.find(entry => entry.oilId === 'toyota-camry-2013-2gr-fe');
const avalon = entries.find(entry => entry.oilId === 'toyota-avalon-2013-2gr-fe');
assert.deepEqual(validate(entries), []);
assert.equal(camry.coverage, 'complete');
assert.equal(avalon.coverage, 'partial');
assert.equal(hasCompleteCoverage(camry), true);
assert.ok(links.some(link => link.oilId === camry.oilId && link.engineId === camry.engineId && link.registryEvidence));
assert.ok(!links.some(link => link.oilId === avalon.oilId));
assert.equal(engines.get('toyota-2gr-fe').verification.status, 'legacyPending');
assert.equal(links.length, 16);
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
const incomplete = structuredClone(camry);
incomplete.configurations.pop();
assert.equal(hasCompleteCoverage(incomplete), false);
const duplicate = structuredClone(camry);
duplicate.configurations[1] = structuredClone(duplicate.configurations[0]);
assert.equal(hasCompleteCoverage(duplicate), false);
const missingReview = structuredClone(camry);
delete missingReview.coverageReview;
assert.equal(hasCompleteCoverage(missingReview), false);
const missingSource = structuredClone(camry);
missingSource.evidence = missingSource.evidence.filter(source => source.id !== 'toyota-models');
assert.equal(hasCompleteCoverage(missingSource), false);
const flippedAvalon = structuredClone(entries);
flippedAvalon[1].coverage = 'complete';
assert.ok(validate(flippedAvalon).some(error => error.includes('exhaustive')));
const oneTransmission = structuredClone(camry);
oneTransmission.evidence.find(source => source.id === 'toyota-transmission').scope.trim = 'SE';
assert.equal(hasCompleteCoverage(oneTransmission), false);
for (const [field, value] of [['years', '2014'], ['market', 'CA']]) {
  const edited = structuredClone(camry);
  edited.evidence.find(source => source.id === 'vin-row').scope[field] = value;
  assert.equal(hasCompleteCoverage(edited), false);
}
const unsubstantiated = structuredClone(camry);
unsubstantiated.configurations[1].trim = 'LE';
assert.equal(hasCompleteCoverage(unsubstantiated), false);
console.log('PASS source-linked Camry configurations, exhaustive scope, identity and duplicate rejection');
