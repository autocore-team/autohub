import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'tire-calculator.html'), 'utf8');

function extract(pattern) {
  const match = html.match(pattern);
  assert.ok(match, `Could not find ${pattern}`);
  return match[1] ?? match[0];
}

const optionSets = vm.runInNewContext(`(${extract(/const optionSets = ([\s\S]*?);\s*const /)})`);
const urlRanges = vm.runInNewContext(`(${extract(/const urlRanges = ([\s\S]*?);\s*const /)})`);
const defaults = vm.runInNewContext(`(${extract(/const defaults = ([\s\S]*?);\s*let lang/)})`);
const valueFromUrl = extract(/function valueFromUrl\(key\) \{[\s\S]*?\n    \}/);

function readUrlValue(search, key) {
  return vm.runInNewContext(`${valueFromUrl}\nvalueFromUrl(key)`, {
    window: { location: { search } },
    URLSearchParams,
    defaults,
    urlRanges,
    key
  });
}

for (const [query, key, expected] of [
  ['?et1=0', 'et1', 0],
  ['?et2=-25', 'et2', -25],
  ['?et1=-60', 'et1', -60],
  ['?et1=80', 'et1', 80],
  ['?et1=81', 'et1', 45],
  ['?et1=-61', 'et1', 45],
  ['?w1=9999', 'w1', 195],
  ['?p1=0', 'p1', 65],
  ['?d1=0', 'd1', 15],
  ['?d1=27', 'd1', 15],
  ['?w2=abc', 'w2', 205],
  ['?w2=', 'w2', 205],
  ['?et1=', 'et1', 45],
  ['?et1=%20%20', 'et1', 45],
  ['?et1=Infinity', 'et1', 45],
  ['?w1=205.5', 'w1', 205.5],
  ['', 'et1', 45]
]) {
  assert.equal(readUrlValue(query, key), expected, `${query || 'Missing query'} for ${key}`);
}
console.log('PASS Tire URL validation and fallback');

for (const [id, value] of Object.entries(defaults)) {
  assert.equal(readUrlValue(`?${id}=${value}`, id), value, `Default round-trip for ${id}`);
  assert.equal(readUrlValue('', id), value, `Missing ${id} falls back to default`);
}
console.log('PASS Tire defaults round-trip through URL parameters');

for (const [option, field] of Object.entries({ width: 'w', profile: 'p', rim: 'd', rimWidth: 'j', offset: 'et' })) {
  const [min, max] = urlRanges[field];
  for (const value of optionSets[option]) {
    assert.ok(value >= min && value <= max, `${option} value ${value} is outside the URL range`);
  }
}
console.log('PASS Tire dropdown options stay within URL ranges');

const { width, profile, rimWidth, offset } = optionSets;
assert.ok(offset.includes(0));
assert.ok(offset.some((value) => value < 0));
assert.equal(Math.min(...offset), -30);
assert.equal(Math.max(...offset), 70);
for (let index = 1; index < offset.length; index += 1) {
  assert.equal(offset[index] - offset[index - 1], 1);
}
assert.ok(width.includes(325));
assert.ok(width.includes(355));
assert.ok(profile.includes(85));
assert.ok(rimWidth.includes(12.0));
console.log('PASS Extended tire and wheel options');

assert.match(html, /@media \(max-width: 1120px\)\s*\{\s*\.form-grid\s*\{\s*grid-template-columns: repeat\(2, minmax\(120px, 1fr\)\)/);
console.log('PASS Tire form switches to two columns at 1120px');

assert.ok(html.includes("params.get('lang')"));
assert.ok(html.includes("params.set('lang', lang)"));
console.log('PASS Tire language URL parameter is preserved');
