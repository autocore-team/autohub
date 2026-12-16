import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readTireRimSource, validateTireRimSource } from '../../scripts/tires/validate-rim-width-data.mjs';

const source = readTireRimSource();
validateTireRimSource(source);
assert.ok(source.ranges.length > 0);

for (const [label, invalid] of [
  ['policy', { ...source, policy: 'approval' }],
  ['units', { ...source, units: { ...source.units, rim: 'mm' } }],
  ['missing reference', { ...source, sources: [] }],
  ['insecure source', { ...source, sources: [{ ...source.sources[0], url: 'http://example.org' }] }],
  ['blank disclaimer', { ...source, disclaimer: ' ' }],
  ['wrong tuple length', { ...source, ranges: [[225, 45, 17, 7]] }],
  ['fractional section width', { ...source, ranges: [[225.5, 45, 17, 7, 8.5]] }],
  ['aspect ratio out of bounds', { ...source, ranges: [[225, 91, 17, 7, 8.5]] }],
  ['rim diameter out of bounds', { ...source, ranges: [[225, 45, 27, 7, 8.5]] }],
  ['quarter-inch step', { ...source, ranges: [[225, 45, 17, 7.25, 8.5]] }],
  ['string width', { ...source, ranges: [[225, 45, 17, '7', 8.5]] }],
  ['range out of bounds', { ...source, ranges: [[225, 45, 17, 3, 8.5]] }],
  ['empty range', { ...source, ranges: [[225, 45, 17, 7, 7]] }],
  ['duplicate size', { ...source, ranges: [[225, 45, 17, 7, 8.5], [225, 45, 17, 6, 8.5]] }]
]) {
  assert.throws(() => validateTireRimSource(invalid), { code: 'ERR_ASSERTION' }, label);
}
console.log('PASS Tire source structure, bounds, half-inch steps and unique full-size keys');

const sourceMap = new Map(source.ranges.map(([width, profile, rim, ...range]) => [`${width}/${profile}/${rim}`, range]));
for (const [size, expected] of [
  ['205/60/15', [5.5, 7.5]],
  ['245/40/18', [8, 9.5]],
  ['265/65/17', [7.5, 9.5]],
  ['245/70/16', [6.5, 8]],
  ['225/45/17', [7, 8.5]],
  ['205/55/16', [5.5, 7.5]]
]) {
  assert.deepEqual(sourceMap.get(size), expected, size);
}
console.log('PASS Six reference rim-width range spot checks');

assert.deepEqual(sourceMap.get('185/65/14'), [5, 6.5], 'Premier chart range for 185/65 R14');
console.log('PASS Corrected 185/65 R14 range matches Premier');

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const window = {};
vm.runInNewContext(read('../../data/tires/rim-width-ranges.js'), { window });
const data = window.AUTOHUB_TIRE_RIM_DATA;
assert.equal(data.policy, source.policy);
assert.equal(Object.keys(data.ranges).length, source.ranges.length);
for (const [size, range] of sourceMap) {
  assert.deepEqual(Array.from(data.ranges[size]), range, size);
}
console.log('PASS Generated browser data matches every source tuple');

const html = read('../../tire-calculator.html');
function extract(pattern) {
  const match = html.match(pattern);
  assert.ok(match, `Could not find ${pattern}`);
  return match[1] ?? match[0];
}

const translations = vm.runInNewContext(`(${extract(/const translations = ([\s\S]*?);\s*const optionSets/)})`);
const elements = new Map();
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, { value: '', className: '', textContent: '' });
    return elements.get(id);
  }
};
const functions = ['formatJ', 'rimWidthRange', 'renderRimFit'].map((name) => (
  extract(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}`))
));
const context = { window, document, t: (key) => translations.en[key] };
vm.runInNewContext(functions.join('\n'), context);

function render([width, profile, rim], rimWidth) {
  document.getElementById('w1').value = String(width);
  document.getElementById('p1').value = String(profile);
  document.getElementById('d1').value = String(rim);
  document.getElementById('j1').value = String(rimWidth);
  context.renderRimFit('rimFit1', 'w1', 'p1', 'd1', 'j1');
  return document.getElementById('rimFit1');
}

for (const width of [7, 7.5, 8.5]) {
  const note = render([225, 45, 17], width);
  assert.equal(note.className, 'rim-fit ok');
  assert.equal(note.textContent, `Rim width ${width}J is within the reference range 7–8.5J for 225/45 R17.`);
}
for (const width of [6, 9]) {
  const note = render([225, 45, 17], width);
  assert.equal(note.className, 'rim-fit warn');
  assert.match(note.textContent, /outside the reference range 7–8\.5J for 225\/45 R17/);
}
assert.equal(context.rimWidthRange(225, 45, 24), null, 'Lookup must use the exact rim diameter');
const missingSize = render([125, 80, 13], 5);
assert.equal(missingSize.className, 'rim-fit unknown');
assert.match(missingSize.textContent, /No reference rim-width range for 125\/80 R13/);
delete window.AUTOHUB_TIRE_RIM_DATA;
const missingData = render([225, 45, 17], 7.5);
assert.equal(missingData.className, 'rim-fit unknown');
assert.match(missingData.textContent, /No reference rim-width range for 225\/45 R17/);
console.log('PASS Rim-width notes for in-range, out-of-range and unavailable data');

for (const id of ['rimFit1', 'rimFit2']) {
  assert.ok(html.includes(`id="${id}" aria-live="polite"`));
}
assert.match(html, /<script src="data\/tires\/rim-width-ranges\.js"><\/script>\s*<script>\s*const translations/);
const ids = vm.runInNewContext(extract(/const ids = (\[[^\]]+\]);/));
assert.deepEqual(Array.from(ids), ['w1', 'p1', 'd1', 'j1', 'et1', 'w2', 'p2', 'd2', 'j2', 'et2']);
assert.ok(html.includes("params.set('lang', lang)"));
console.log('PASS Rim-width script load order, note IDs and existing calculator URL contract');
