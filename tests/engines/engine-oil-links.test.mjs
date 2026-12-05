import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSourceData } from '../../scripts/engines/lib.mjs';
import { isPublicOilRecord, loadCanonical } from '../../scripts/oil/validate.mjs';
import links from '../../data/engine-oil-links.js';
import publicOil from '../../oil-data.js';

const engineIds = new Set(readSourceData().records.map(({ id }) => id));
const canonical = loadCanonical();
const published = new Map(publicOil.records.map(record => [record.id, record]));
const canonicalRecords = new Map(canonical.records.map(record => [record.id, record]));
const bodyNames = { sedan: 'Sedan', coupe: 'Coupe', hatchback: 'Hatchback' };

function validateLinks(entries) {
  const pairs = new Set();
  for (const { engineId, oilId, model, body, modelYear, market } of entries) {
    assert.ok(engineIds.has(engineId), 'Unknown Engine ID: ' + engineId);
    const target = canonicalRecords.get(oilId);
    assert.ok(target && target.status !== 'legacyPending' && isPublicOilRecord(target) && published.has(oilId),
      'Oil Guide target is outside published recommendations: ' + oilId);
    const pair = JSON.stringify([engineId, oilId]);
    assert.ok(!pairs.has(pair), 'Duplicate Engine and Oil Guide pair: ' + oilId);
    pairs.add(pair);

    if (body !== undefined) assert.ok(Object.hasOwn(bodyNames, body), 'Unknown body style: ' + body);
    assert.deepEqual({
      model: body ? model + ' ' + bodyNames[body] : model,
      years: { from: modelYear, to: modelYear },
      market: [market]
    }, { model: target.model, years: target.productionYears, market: target.market }, 'Link label must describe its Oil Guide recommendation');
  }
}

validateLinks(links);
assert.throws(() => validateLinks([...links, links[0]]), /Duplicate Engine and Oil Guide pair/);
assert.throws(() => validateLinks([{ ...links[0], engineId: 'missing-engine' }]), /Unknown Engine ID/);
const hidden = canonical.records.find(record => record.status === 'legacyPending');
const quarantined = canonical.legacyRecords.find(record => !canonicalRecords.has(record.id));
for (const oilId of ['missing-oil', hidden.id, canonical.researchRecords[0].id, quarantined.id]) {
  assert.throws(() => validateLinks([{ ...links[0], oilId }]), /outside published recommendations/);
}
assert.throws(() => validateLinks([{ ...links[0], modelYear: 2020 }]), /Link label must describe/);

const html = readFileSync(new URL('../../engines.html', import.meta.url), 'utf8');
assert.match(html, /<script src="data\/engine-oil-links\.js"><\/script>\s*<script>/);
console.log('PASS explicit Engine and Oil Guide pairs, published targets, duplicate rejection and scoped link labels');
