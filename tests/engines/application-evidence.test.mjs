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
assert.equal(avalon.coverage, 'complete');
assert.equal(hasCompleteCoverage(camry), true);
assert.ok(links.some(link => link.oilId === camry.oilId && link.engineId === camry.engineId && link.registryEvidence));
assert.ok(links.some(link => link.oilId === avalon.oilId && link.engineId === avalon.engineId && link.registryEvidence));
assert.equal(engines.get('toyota-2gr-fe').verification.status, 'legacyPending');
assert.equal(links.length, 19);
assert.equal(publicOil.records.filter(record => record.status !== 'legacyPending').length, 131);
const runner = entries.find(entry => entry.oilId === 'toyota-4runner-2013-1gr-fe');
assert.equal(runner.coverage, 'complete');
assert.equal(hasCompleteCoverage(runner), true);
assert.equal(engines.get(runner.engineId).verification.status, 'legacyPending');
assert.ok(links.some(link => link.oilId === runner.oilId && link.engineId === runner.engineId && link.registryEvidence));
assert.deepEqual(runner.configurations.map(({trim,driveType,transmission}) => [trim,driveType,transmission]), [
  ['SR5','2WD','5AT'], ['SR5','4WD','5AT'], ['Limited','2WD','5AT'], ['Limited','4WD','5AT'], ['Trail','4WD','5AT']
]);
for (const mutate of [
  e => { e.configurations.pop(); },
  e => { e.configurations.pop(); e.coverageReview.expected.pop(); },
  e => { e.configurations.push({...e.configurations.at(-1),driveType:'2WD'}); e.coverageReview.expected.push({trim:'Trail',driveType:'2WD'}); },
  e => { e.evidence.find(s => s.id === 'vin-4wd').scope.years = '2014'; },
  e => { e.evidence.find(s => s.id === 'vin-4wd').scope.market = 'CA'; },
]) { const edited = structuredClone(runner); mutate(edited); assert.equal(hasCompleteCoverage(edited), false); }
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
assert.equal(hasCompleteCoverage(avalon), true);
for (const mutate of [
  entry => entry.configurations.pop(),
  entry => { entry.configurations[0].trim = 'XLE Hybrid'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-specs').scope.years = '2014'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-specs').scope.market = 'CA'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-drive').excerpt = 'Drive is unspecified.'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-drive').scope.powertrain = 'hybrid'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-drive').excerpt = 'V6-powered Sienna uses front-wheel-drive. Avalon is mentioned separately.'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-specs').excerpt = 'Avalon V6 | Avalon Hybrid | Gasoline Engine | Type/Displacement | 2AR-FXE | 2GR-FE | Transaxle | Type | 6-speed AT | E-CVT'; },
  entry => { entry.evidence.find(s => s.id === 'toyota-v6-specs').excerpt = 'Avalon V6 | Avalon Hybrid | Gasoline Engine | Type/Displacement | 2GR-FE | 2AR-FXE | Transaxle | Type | E-CVT | 6-speed AT'; },
  entry => { entry.configurations[0].driveType = '4WD'; },
  entry => { entry.configurations = entry.configurations.slice(0, 3); entry.coverageReview.expected = entry.coverageReview.expected.slice(0, 3); },
]) {
  const edited = structuredClone(avalon);
  mutate(edited);
  assert.equal(hasCompleteCoverage(edited), false);
}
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
const venza = entries.find(entry => entry.oilId === 'toyota-venza-2013-2gr-fe');
assert.equal(venza.coverage, 'complete');
assert.equal(venza.configurations.length, 6);
assert.equal(hasCompleteCoverage(venza), true);
assert.ok(links.some(link => link.oilId === venza.oilId && link.engineId === venza.engineId && link.registryEvidence));
const missingTrim = structuredClone(venza);
missingTrim.configurations = missingTrim.configurations.filter(item => item.trim !== 'XLE');
assert.equal(hasCompleteCoverage(missingTrim), false);
missingTrim.coverageReview.expected = missingTrim.coverageReview.expected.filter(item => item.trim !== 'XLE');
assert.equal(hasCompleteCoverage(missingTrim), false, 'deleting the trim from both lists must not hide source evidence');
const missingDrive = structuredClone(venza);
missingDrive.configurations = missingDrive.configurations.filter(item => item.trim !== 'LE' || item.driveType !== '4WD');
missingDrive.coverageReview.expected = missingDrive.coverageReview.expected.filter(item => item.trim !== 'LE' || item.driveType !== '4WD');
assert.equal(hasCompleteCoverage(missingDrive), false);
const unverifiedGearbox = structuredClone(venza);
unverifiedGearbox.evidence.find(item => item.id === 'toyota-transmission').excerpt = 'Transmission is not specified.';
assert.equal(hasCompleteCoverage(unverifiedGearbox), false);
const wrongYear = structuredClone(venza);
wrongYear.evidence.find(item => item.id === 'vin-2wd').scope.years = '2014';
assert.equal(hasCompleteCoverage(wrongYear), false);
const repeated = structuredClone(venza);
repeated.configurations[1] = structuredClone(repeated.configurations[0]);
assert.equal(hasCompleteCoverage(repeated), false);
const noSource = structuredClone(venza);
noSource.evidence = [];
assert.equal(hasCompleteCoverage(noSource), false);
console.log('PASS Venza complete configurations, separate sources and negative coverage cases');
const unsupportedSource = structuredClone(venza);
unsupportedSource.evidence.find(item => item.id === 'toyota-models').url = 'https://example.com/claimed-source';
assert.equal(hasCompleteCoverage(unsupportedSource), false);
const unsupportedCode = structuredClone(venza);
unsupportedCode.configurations[0].code = 'FAKE';
assert.equal(hasCompleteCoverage(unsupportedCode), false);
const shiftedYear = structuredClone(venza);
shiftedYear.vehicle.modelYear = 2014;
for (const source of shiftedYear.evidence) source.scope.years = '2014';
assert.equal(hasCompleteCoverage(shiftedYear), false, 'source locator must bind the actual year');
