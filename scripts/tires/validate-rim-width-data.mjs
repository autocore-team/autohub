import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const sourcePath = new URL('../../data/tires/source/rim-width-ranges.json', import.meta.url);
const schemaPath = new URL('../../data/tires/source/schema.json', import.meta.url);
const units = { width: 'mm', profile: '%', rim: 'inch', minJ: 'inch', maxJ: 'inch' };
const sourceFields = ['id', 'type', 'title', 'url', 'accessedAt'];

function isNonBlank(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function readTireRimSource() {
  JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  return JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
}

export function validateTireRimSource(source) {
  assert.ok(source && typeof source === 'object' && !Array.isArray(source), 'Expected a source object');
  assert.equal(source.schemaVersion, 1, 'Expected schemaVersion 1');
  assert.equal(source.asset, 'tire-rim-width-reference', 'Unexpected asset');
  assert.equal(source.policy, 'advisory-reference', 'Expected advisory-reference policy');
  for (const [field, unit] of Object.entries(units)) {
    assert.equal(source.units?.[field], unit, `Invalid or missing unit for ${field}`);
  }

  assert.ok(Array.isArray(source.sources) && source.sources.length > 0, 'At least one reference source is required');
  for (const [index, reference] of source.sources.entries()) {
    for (const field of sourceFields) {
      assert.ok(isNonBlank(reference?.[field]), `Source ${index + 1} needs a non-empty ${field}`);
    }
    assert.ok(reference.url.startsWith('https://') && URL.canParse(reference.url), `Source ${reference.id} needs a valid HTTPS URL`);
  }
  assert.ok(isNonBlank(source.disclaimer), 'A non-empty disclaimer is required');

  assert.ok(Array.isArray(source.ranges), 'Expected a ranges array');
  const sizes = new Set();
  for (const [index, tuple] of source.ranges.entries()) {
    assert.ok(Array.isArray(tuple) && tuple.length === 5, `Range ${index + 1} must be a five-item tuple`);
    const [width, profile, rim, minJ, maxJ] = tuple;
    const key = `${width}/${profile}/${rim}`;
    assert.ok(Number.isInteger(width) && width >= 100 && width <= 400, `Invalid width for ${key}`);
    assert.ok(Number.isInteger(profile) && profile >= 15 && profile <= 90, `Invalid profile for ${key}`);
    assert.ok(Number.isInteger(rim) && rim >= 10 && rim <= 26, `Invalid rim diameter for ${key}`);
    assert.ok(
      typeof minJ === 'number' && typeof maxJ === 'number' &&
      Number.isInteger(minJ * 2) && Number.isInteger(maxJ * 2) &&
      minJ >= 3.5 && minJ < maxJ && maxJ <= 14,
      `Invalid half-inch rim-width range for ${key}`
    );
    assert.ok(!sizes.has(key), `Duplicate rim-width range for ${key}`);
    sizes.add(key);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = readTireRimSource();
  validateTireRimSource(source);
  console.log(`PASS Tire rim-width source: ${source.ranges.length} unique sizes and ${source.sources.length} references`);
}
