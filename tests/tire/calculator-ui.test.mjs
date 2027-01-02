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

function readLiteral(pattern) {
  return vm.runInNewContext(`(${extract(pattern)})`);
}

const optionSets = readLiteral(/const optionSets = ([\s\S]*?);\s*const /);
const defaults = readLiteral(/const defaults = ([\s\S]*?);\s*let lang/);
const ids = readLiteral(/const ids = ([\s\S]*?);\s*let speed/);
const translations = readLiteral(/const translations = ([\s\S]*?);\s*const optionSets/);
const elements = new Map();
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '' });
    return elements.get(id);
  }
};
const context = {
  document,
  window: { location: { search: '' }, history: { replaceState() {} } },
  URLSearchParams,
  optionSets,
  defaults,
  ids,
  calculate() {},
  updateUrl() {},
  translatePage() {},
  updateVisualization() {},
  t(key) { return key; }
};
const functions = ['fillSelect', 'swapSizes', 'resetCalculator', 'speedFromUrl', 'unitFromUrl'];
const source = functions.map((name) => extract(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n    \\}`)));
vm.runInNewContext(source.join('\n'), context);

for (const [query, expected] of [
  ['sp=60', 60], ['sp=1', 1], ['sp=300', 300], ['sp=0', 100],
  ['sp=301', 100], ['sp=abc', 100], ['sp=Infinity', 100], ['sp=', 100], ['', 100]
]) {
  assert.equal(context.speedFromUrl(new URLSearchParams(query)), expected, query || 'Missing speed');
}
for (const [query, expected] of [
  ['unit=mph', 'mph'], ['unit=kmh', 'kmh'], ['unit=foo', 'kmh'], ['', 'kmh']
]) {
  assert.equal(context.unitFromUrl(new URLSearchParams(query)), expected, query || 'Missing unit');
}
console.log('PASS Tire speed and unit URL parsing and defaults');

function seedSelects(values) {
  for (const [id, value] of Object.entries(values)) document.getElementById(id).value = String(value);
}

const sizes = { w1: 205, p1: 55, d1: 16, j1: 6.5, et1: 45, w2: 225, p2: 45, d2: 17, j2: 7.5, et2: 40 };
const swapped = { w1: 225, p1: 45, d1: 17, j1: 7.5, et1: 40, w2: 205, p2: 55, d2: 16, j2: 6.5, et2: 45 };
seedSelects(sizes);
context.swapSizes();
for (const id of ids) {
  assert.equal(Number(document.getElementById(id).value), swapped[id], `Swapped ${id}`);
}

seedSelects({ w1: 205.5, et1: -44 });
context.swapSizes();
assert.equal(Number(document.getElementById('w2').value), 205.5);
assert.match(document.getElementById('w2').innerHTML, /<option value="205\.5">/);
assert.equal(Number(document.getElementById('et2').value), -44);
assert.match(document.getElementById('et2').innerHTML, /<option value="-44">/);
console.log('PASS Tire swap mirrors all fields and retains custom options');

seedSelects({ ...sizes, speedInput: 77, unitSelect: 'mph' });
context.speed = 77;
context.unit = 'mph';
context.resetCalculator();
for (const id of ids) {
  assert.equal(document.getElementById(id).value, String(defaults[id]), `Reset ${id}`);
}
assert.equal(context.speed, 100);
assert.equal(context.unit, 'kmh');
assert.equal(document.getElementById('speedInput').value, '100');
assert.equal(document.getElementById('unitSelect').value, 'kmh');
console.log('PASS Tire reset restores wheel and speed defaults');

assert.deepEqual(Array.from(ids), ['w1', 'p1', 'd1', 'j1', 'et1', 'w2', 'p2', 'd2', 'j2', 'et2']);
assert.ok(html.includes("params.set('lang', lang)"));
for (const locale of ['en', 'es', 'fr', 'de']) {
  assert.ok(Object.hasOwn(translations[locale], 'actualAt'));
  assert.ok(!Object.hasOwn(translations[locale], 'actualSpeed'));
}
for (const id of ['swapButton', 'resetButton', 'speedInput', 'unitSelect', 'actualSpeedLabel']) {
  assert.ok(html.includes(`id="${id}"`), `Missing ${id}`);
}
console.log('PASS Tire calculator IDs, language parameter and speed label contracts');

for (const locale of ['en', 'es', 'fr', 'de']) {
  const file = `${locale === 'en' ? '' : `${locale}/`}tire-calculator.html`;
  const localizedHtml = fs.readFileSync(path.join(root, file), 'utf8');
  const updateUrl = localizedHtml.match(/function updateUrl\(\) \{[\s\S]*?\n    \}/)?.[0];
  assert.ok(updateUrl, `Missing URL update in ${file}`);
  const location = new URL(`https://d3orient.com/${file}?w1=205#tire-markings`);
  let destination;
  vm.runInNewContext(`${updateUrl}\nupdateUrl();`, {
    document, ids, speed: 100, unit: 'kmh', lang: locale, URLSearchParams,
    window: { location, history: { replaceState(_state, _title, url) { destination = new URL(url, location); } } }
  });
  assert.equal(destination.hash, '#tire-markings', file);
  assert.equal(destination.searchParams.get('lang'), locale === 'en' ? 'en' : null, file);
}
console.log('PASS Tire calculator keeps the reference hash exactly once in all four languages');
