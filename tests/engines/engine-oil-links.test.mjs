import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { canonicalFingerprint, readSourceData } from '../../scripts/engines/lib.mjs';
import { additionalFitmentErrors, coversAdditionalOilApplication, oilModelForFitment } from '../../scripts/engines/additional-fitments.mjs';
import { verificationPolicyErrors } from '../../scripts/engines/verification-policy.mjs';
import { isPublicOilRecord, loadCanonical } from '../../scripts/oil/validate.mjs';
import links from '../../data/engine-oil-links.js';
import publicOil from '../../oil-data.js';
import { hasCompleteCoverage, validateApplicationEvidence } from '../../scripts/engines/validate-application-evidence.mjs';
const evidenceRegistry = JSON.parse(readFileSync(new URL('../../data/engine-oil-application-evidence.json', import.meta.url), 'utf8'));

const engineRecords = readSourceData().records;
const engineById = new Map(engineRecords.map(record => [record.id, record]));
const canonical = loadCanonical();
const published = new Map(publicOil.records.map(record => [record.id, record]));
const canonicalRecords = new Map(canonical.records.map(record => [record.id, record]));
const hondaPilotId = 'batch11-honda-j35y6-pilot-iii-usa-2020';

function validateLinks(entries, engines = engineById, registry = evidenceRegistry) {
  const pairs = new Set();
  for (const { engineId, oilId, model, body, modelYear, market, registryEvidence } of entries) {
    const engine = engines.get(engineId);
    assert.ok(engine, 'Unknown Engine ID: ' + engineId);
    const target = canonicalRecords.get(oilId);
    assert.ok(target && target.status !== 'legacyPending' && isPublicOilRecord(target) && published.has(oilId),
      'Oil Guide target is outside published recommendations: ' + oilId);
    const pair = JSON.stringify([engineId, oilId]);
    assert.ok(!pairs.has(pair), 'Duplicate Engine and Oil Guide pair: ' + oilId);
    pairs.add(pair);

    if (registryEvidence || registry.some(item => item.engineId === engineId && item.oilId === oilId)) {
      assert.equal(registryEvidence, true, 'Camry link requires registry evidence');
      const evidence = registry.find(item => item.engineId === engineId && item.oilId === oilId);
      assert.ok(evidence && evidence.coverage === 'complete' && hasCompleteCoverage(evidence) && !validateApplicationEvidence([evidence], engines, canonicalRecords).length, 'Public pair requires complete validated registry evidence');
    }

    if (engine.verification.additionalFitments) {
      assert.equal(target.engineCode, engine.code, 'Oil Guide target must match the exact Engine code');
      const originalScope = engine.verification.scope;
      const inOriginalScope = target.productionYears.from === originalScope.years.from
        && target.productionYears.to === originalScope.years.to
        && target.market.length === 1 && target.market[0] === 'US'
        && target.make === engine.maker && ['Civic Sedan', 'Civic Coupe'].includes(target.model);
      if (!inOriginalScope) {
        assert.ok(coversAdditionalOilApplication(engine, target), 'Additional fitments must cover every Oil Guide variant: ' + oilId);
      }
    }

    assert.deepEqual({
      model: body ? oilModelForFitment(target.make, model, body) : model,
      years: { from: modelYear, to: modelYear },
      market: [market]
    }, { model: target.model, years: target.productionYears, market: target.market }, 'Link label must describe its Oil Guide recommendation');
  }
}

validateLinks(links);
const partialRegistry = structuredClone(evidenceRegistry);
partialRegistry.find(entry => entry.oilId === 'toyota-camry-2013-2gr-fe').coverage = 'partial';
assert.throws(() => validateLinks(links, engineById, partialRegistry), /complete validated registry evidence/);
const missingRegistry = evidenceRegistry.filter(entry => entry.oilId !== 'toyota-camry-2013-2gr-fe');
assert.throws(() => validateLinks(links, engineById, missingRegistry), /complete validated registry evidence/);
const partialAvalon = structuredClone(evidenceRegistry);
partialAvalon.find(entry => entry.oilId === 'toyota-avalon-2013-2gr-fe').coverage = 'partial';
assert.throws(() => validateLinks(links, engineById, partialAvalon), /complete validated registry evidence/);
assert.throws(() => validateLinks([...links, links[0]]), /Duplicate Engine and Oil Guide pair/);
assert.throws(() => validateLinks([{ ...links[0], engineId: 'missing-engine' }]), /Unknown Engine ID/);
const hidden = canonical.records.find(record => record.status === 'legacyPending');
const quarantined = canonical.legacyRecords.find(record => !canonicalRecords.has(record.id));
for (const oilId of ['missing-oil', hidden.id, canonical.researchRecords[0].id, quarantined.id]) {
  assert.throws(() => validateLinks([{ ...links[0], oilId }]), /outside published recommendations/);
}
assert.throws(() => validateLinks([{ ...links[0], modelYear: 2020 }]), /Link label must describe/);

const html = readFileSync(new URL('../../engines.html', import.meta.url), 'utf8');
assert.match(html, /<script src="data\/engine-oil-links\.js\?v=[^"]+"><\/script>\s*<script>/);
const oilHtml = readFileSync(new URL('../../oil-guide.html', import.meta.url), 'utf8');
assert.equal(html.match(/data\/engine-oil-links\.js\?v=[^"]+/)?.[0], oilHtml.match(/data\/engine-oil-links\.js\?v=[^"]+/)?.[0]);
console.log('PASS explicit Engine and Oil Guide pairs, published targets, duplicate rejection and scoped link labels');

const pilotId = 'batch11-honda-k20c2-civic-x-usa-2019';
const pilot = engineById.get(pilotId);
const pilotLinks = links.filter(link => link.engineId === pilotId);
assert.equal(links.length, 18);
assert.deepEqual(pilotLinks.map(link => link.oilId).sort(), [
  'honda-civic-coupe-2017-k20c2', 'honda-civic-coupe-2018-k20c2', 'honda-civic-coupe-2019-k20c2',
  'honda-civic-sedan-2017-k20c2', 'honda-civic-sedan-2018-k20c2', 'honda-civic-sedan-2019-k20c2'
]);
const fits = pilot.verification.additionalFitments;
assert.deepEqual(fits.map(({modelYear, body, modelCode, transmission}) => [modelYear, body, modelCode, transmission]), [
  [2017, 'sedan', 'FC2E5', '6MT'], [2017, 'sedan', 'FC2F5', 'CVT'], [2017, 'coupe', 'FC4B5', 'CVT'],
  [2018, 'sedan', 'FC2F5', 'CVT'], [2018, 'coupe', 'FC4B5', 'CVT']
]);
assert.deepEqual(additionalFitmentErrors(pilot, canonicalRecords), []);
assert.deepEqual(engineRecords.filter(record => Object.hasOwn(record.verification, 'additionalFitments')).map(record => record.id).sort(), [pilotId, hondaPilotId].sort());
const originalRecords = structuredClone(engineRecords);
delete originalRecords.find(record => record.id === hondaPilotId).verification.additionalFitments;
assert.equal(createHash('sha256').update(canonicalFingerprint(originalRecords)).digest('hex'),
  'd814f3df1e785472272f0c6e16014053b5b050fa8ea0c6df7ac6099759fa89e9',
  'Only the five Honda Pilot fitments may differ from the prior dataset');
delete originalRecords.find(record => record.id === pilotId).verification.additionalFitments;
assert.equal(createHash('sha256').update(canonicalFingerprint(originalRecords)).digest('hex'),
  '909d563c0284f73f74baa4f91b17f4e20fb50f59e1f6504a5647988731f9e811',
  'The pilot may only append the five fitments to the former canonical dataset');

for (const [field, value] of [['modelYear', 2018], ['body', 'coupe'], ['market', 'CA'], ['transmission', 'CVT'],
  ['trim', 'CIVIC EX'], ['driveType', '4WD'], ['engineCode', 'K20C4'], ['modelCode', 'FC2F5']]) {
  const wrong = structuredClone(pilot);
  wrong.verification.additionalFitments[0][field] = value;
  assert.match(additionalFitmentErrors(wrong, canonicalRecords).join(' '), /does not match a confirmed Oil Guide vehicle and model-code tuple/);
  const updated = new Map(engineById).set(pilotId, wrong);
  assert.throws(() => validateLinks(pilotLinks, updated), /must cover every Oil Guide variant/);
}
const wrongPage = structuredClone(pilot);
wrongPage.verification.additionalFitments[0].evidence.page = 7;
assert.match(additionalFitmentErrors(wrongPage, canonicalRecords).join(' '), /exact reviewed Part 565 page/);
const missingManual = structuredClone(pilot);
missingManual.verification.additionalFitments.shift();
assert.throws(() => validateLinks(pilotLinks, new Map(engineById).set(pilotId, missingManual)), /every Oil Guide variant.*2017/);
const inventedPower = structuredClone(pilot);
inventedPower.verification.additionalFitments[0].performance = { powerKw: 117.8 };
assert.match(additionalFitmentErrors(inventedPower, canonicalRecords).join(' '), /only an exact vehicle tuple and its evidence reference/);
inventedPower.verification.sourceRefs.pop();
assert.match(verificationPolicyErrors(inventedPower).join(' '), /performance\.powerKw.*not covered/);
console.log('PASS five Civic applications preserve all prior engine data, scope and links; every new Oil Guide variant requires exact identity evidence');

const hondaPilot = engineById.get(hondaPilotId);
const hondaPilotLinks = links.filter(link => link.engineId === hondaPilotId);
assert.deepEqual(hondaPilotLinks.map(link => link.oilId), [2017, 2018, 2019].map(year => 'honda-pilot-' + year + '-j35y6'));
assert.deepEqual(hondaPilot.verification.additionalFitments.map(row => [row.modelYear, row.body, row.modelCode, row.driveType, row.transmission]), [
  [2017, 'suv', 'YF5H1', '2WD', '6AT'], [2017, 'suv', 'YF6H1', '4WD', '6AT'],
  [2018, 'suv', 'YF5H1', '2WD', '6AT'], [2018, 'suv', 'YF6H1', '4WD', '6AT'],
  [2019, 'suv', 'YF5H1', '2WD', '6AT']
]);
assert.deepEqual(additionalFitmentErrors(hondaPilot, canonicalRecords), []);
assert.equal(oilModelForFitment('Honda', 'Pilot', 'suv'), 'Pilot');
assert.equal(oilModelForFitment('Honda', 'Passport', 'suv'), null);
assert.equal(oilModelForFitment('Honda', 'Pilot', undefined), null);

const wrongBody = structuredClone(hondaPilot);
wrongBody.verification.additionalFitments[0].body = 'sedan';
assert.match(additionalFitmentErrors(wrongBody, canonicalRecords).join(' '), /does not match a confirmed Oil Guide vehicle and model-code tuple/);
assert.throws(() => validateLinks([{ ...hondaPilotLinks[0], body: 'sedan' }]), /Link label must describe/);
for (const year of [2017, 2018]) {
  const incomplete = structuredClone(hondaPilot);
  incomplete.verification.additionalFitments = incomplete.verification.additionalFitments
    .filter(row => row.modelYear !== year || row.driveType === '2WD');
  assert.throws(() => validateLinks(hondaPilotLinks, new Map(engineById).set(hondaPilotId, incomplete)),
    new RegExp('must cover every Oil Guide variant: honda-pilot-' + year));
}

const oil2019 = canonicalRecords.get('honda-pilot-2019-j35y6');
const widerOil2019 = structuredClone(oil2019);
widerOil2019.applicationEvidence.applications.push({ code: 'YF6H1', trim: 'PILOT LX', transmission: '6AT', driveType: '4WD' });
assert.equal(coversAdditionalOilApplication(hondaPilot, oil2019), true);
assert.equal(coversAdditionalOilApplication(hondaPilot, widerOil2019), false);
const widerPilot = structuredClone(hondaPilot);
widerPilot.verification.additionalFitments.push({
  ...widerPilot.verification.additionalFitments.at(-1), driveType: '4WD', modelCode: 'YF6H1'
});
assert.match(additionalFitmentErrors(widerPilot, canonicalRecords).join(' '), /does not match a confirmed Oil Guide vehicle and model-code tuple/);
console.log('PASS Honda Pilot exact SUV evidence, both drives for MY2017–2018 and only 2WD for MY2019');
