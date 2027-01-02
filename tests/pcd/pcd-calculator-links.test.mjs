import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { internalLinks, managedBlock } from '../../scripts/site/link-graph.mjs';

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
const { pages: manifest } = JSON.parse(read('data/pcd/pages-manifest.json'));
const context = { URLSearchParams };
context.window = context;
vm.createContext(context);
vm.runInContext(read('assets/js/tire-size-links.js'), context);
vm.runInContext(read('assets/js/pcd-search.js'), context);
const { parseTireSize, parseWheelSize, matchWheelForTire, buildTireCalcLink, buildRecordLinks } = context.AUTOHUB_TIRE_LINKS;
const { records } = JSON.parse(read('data/pcd/source/vehicles.json'));
const recordById = new Map(records.map((record) => [record.id, record]));
const nonM = recordById.get('bmw-3-series-e46-1998-2006-5x120');
const astra = recordById.get('pcd-b4-mon-opel-astra-h-a04-facelift-2009-5x110');
const firstFitment = nonM.fitments[0];
const plain = (value) => JSON.parse(JSON.stringify(value));

for (const value of ['205/55R16', '205/55 R16', '205/55ZR16', '205/55R16 91V', { size: '205/55R16', position: 'all' }]) {
  assert.deepEqual(plain(parseTireSize(value)), { width: 205, profile: 55, rim: 16 });
}
assert.deepEqual(plain(parseTireSize(firstFitment.tire)), { width: 195, profile: 65, rim: 15 });
assert.deepEqual(plain(parseTireSize(astra.tireSizes[0])), { width: 195, profile: 60, rim: 15 });
for (const value of ['205/55R16<script>', 'abc', '999/99R99', '205/55R16?j1=12', null, { size: '<svg>' }]) {
  assert.equal(parseTireSize(value), null);
}
console.log('PASS Tire-size parsing accepts real source objects and rejects malformed text');

for (const value of ['6.5Jx16 ET45', '6.5J x 16 ET45', '16x6.5J ET45']) {
  assert.deepEqual(plain(parseWheelSize(value)), { widthJ: 6.5, rim: 16, et: 45 });
}
assert.deepEqual(plain(parseWheelSize(firstFitment.wheel)), { widthJ: 6.5, rim: 15, et: 42 });
assert.deepEqual(plain(parseWheelSize(astra.wheelSizes[0])), { widthJ: 6.5, rim: 15, et: 35 });
assert.deepEqual(plain(parseWheelSize({ widthIn: 6.5, diameterIn: 15, offset: { minEt: 35, maxEt: 45 } })), {
  widthJ: 6.5, rim: 15, et: null
});
assert.deepEqual(plain(parseWheelSize('16x6.5J ET-10')), { widthJ: 6.5, rim: 16, et: -10 });
assert.deepEqual(plain(parseWheelSize('6.5Jx16')), { widthJ: 6.5, rim: 16, et: null });
assert.equal(parseWheelSize({ diameterIn: 15, offsetEt: 45 }), null);
assert.equal(parseWheelSize('6.5Jx16 ET45"><svg>'), null);
assert.equal(matchWheelForTire(astra, 17), null);
assert.deepEqual(plain(matchWheelForTire(astra, 15)), { widthJ: 6.5, rim: 15, et: 35 });
assert.equal(matchWheelForTire({ wheelSizes: ['6.5Jx16 ET45', '7Jx16 ET42'] }, 16), null);
console.log('PASS Wheel parsing and single unambiguous record-level wheel matching');

const tire = parseTireSize('205/55R16 91V');
const wheel = parseWheelSize('6.5Jx16 ET0');
const basePath = '../../tire-calculator.html';
assert.deepEqual(plain(buildTireCalcLink({ tire, wheel, basePath, lang: 'fr' })), {
  href: '../../tire-calculator.html?w1=205&p1=55&d1=16&j1=6.5&et1=0&lang=fr',
  label: '205/55 R16',
  rel: 'nofollow'
});
assert.equal(buildTireCalcLink({ tire, basePath, lang: 'es&et1=42' }).href, '../../tire-calculator.html?w1=205&p1=55&d1=16');
assert.equal(buildTireCalcLink({ tire, wheel: parseWheelSize('6.5Jx16'), basePath }).href, '../../tire-calculator.html?w1=205&p1=55&d1=16&j1=6.5');
assert.equal(buildTireCalcLink({ tire, wheel: parseWheelSize('7Jx17 ET50'), basePath }).href, '../../tire-calculator.html?w1=205&p1=55&d1=16');
assert.equal(buildTireCalcLink({ tire: { ...tire, width: '205&et1=40' }, basePath }), null);
assert.equal(buildTireCalcLink({ tire, basePath: 'javascript:alert(1)' }), null);
assert.equal(buildTireCalcLink({ tire, basePath: '//example.org/tire-calculator.html' }), null);
assert.deepEqual(plain(buildRecordLinks({ ...astra, tireSizes: [astra.tireSizes[0], '195/60 R15', 'invalid'] }, basePath)), [{
  href: '../../tire-calculator.html?w1=195&p1=60&d1=15&j1=6.5&et1=35',
  label: '195/60 R15',
  rel: 'nofollow'
}]);
assert.equal(buildRecordLinks(nonM, basePath).find((link) => link.label === '205/55 R16').href, '../../tire-calculator.html?w1=205&p1=55&d1=16');
assert.equal(buildRecordLinks(nonM, basePath).find((link) => link.label === '195/65 R15').href, '../../tire-calculator.html?w1=195&p1=65&d1=15&j1=6.5&et1=42');
console.log('PASS Prefill URLs contain validated Original values and deduplicate by tire size');

const documentedLinks = (record) =>
  Array.from(buildRecordLinks(record, basePath, 'fr', { documentedOnly: true }), ({ href }) => href);
assert.deepEqual(documentedLinks(astra), ['../../tire-calculator.html?w1=195&p1=60&d1=15&lang=fr']);
assert.deepEqual(documentedLinks({
  tireSizes: [firstFitment.tire],
  wheelSizes: [firstFitment.wheel],
  sources: [{ id: 'tires', fields: ['tireSizes'] }, ...nonM.sources],
  fitments: [firstFitment]
}), ['../../tire-calculator.html?w1=195&p1=65&d1=15&j1=6.5&et1=42&lang=fr']);
assert.deepEqual(documentedLinks({
  tireSizes: [firstFitment.tire],
  sources: [{ id: 'hardware', fields: ['boltPattern'] }],
  fitments: [firstFitment]
}), []);
assert.deepEqual(documentedLinks({
  sources: nonM.sources,
  fitments: [{ ...firstFitment, wheel: { ...firstFitment.wheel, offsetEt: undefined } }]
}), ['../../tire-calculator.html?w1=195&p1=65&d1=15&lang=fr']);
console.log('PASS Generated links require documented tires and an explicit sourced pair for both wheel parameters');

const pcd = read('pcd.html');
assert.match(pcd, /<script src="assets\/js\/tire-size-links\.js"><\/script>\s*<script src="assets\/js\/pcd-search\.js">/);
const publicData = vm.runInContext(`${read('pcd-data.js')}\nPCD_DATA`, context);
const publicRecords = publicData.flatMap((maker) => maker.models.flatMap((model) => model.records));
const renderFitmentTire = pcd.match(/    function renderFitmentTire\(fitment\) \{[\s\S]*?\n    \}/)[0];
const escapeHtml = (value) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const render = vm.runInNewContext(`${renderFitmentTire}\nrenderFitmentTire`, {
  searchApi: context.PCD_SEARCH,
  escapeHtml,
  lang: 'de',
  t: (key) => key
});
const firstFitmentLink = context.PCD_SEARCH.tireLinkForFitment(firstFitment, 'de');
assert.deepEqual(internalLinks(render(firstFitment), 'pcd.html').map(({ url, nofollow }) => ({
  href: url.pathname.slice(1) + url.search,
  nofollow
})), [{ href: firstFitmentLink.href, nofollow: true }]);
let populatedRows = 0;
for (const record of publicRecords) {
  for (const fitment of record.fitments) {
    const link = context.PCD_SEARCH.tireLinkForFitment(fitment, 'de');
    if (!fitment.tire) {
      assert.equal(link, null);
      continue;
    }
    populatedRows += 1;
    assert.ok(link, `${record.id} / ${fitment.id}`);
    const params = new URL(link.href, 'https://d3orient.com').searchParams;
    assert.equal(params.get('d1'), String(fitment.wheel.diameterIn));
    assert.equal(params.get('j1'), String(fitment.wheel.widthIn));
    assert.equal(params.get('et1'), String(fitment.wheel.offsetEt));
    assert.equal(params.get('lang'), 'de');
  }
}
assert.ok(populatedRows > 0);
assert.equal(context.PCD_SEARCH.tireLinkForFitment({ tire: '205/55R16<script>' }, 'de'), null);
console.log('PASS All live fitment rows preserve their exact wheel pairing and current language');

const modelPages = {
  'pcd/audi/a3-8p.html': ['audi-a3-8p-base-2003-2013-5x112'],
  'pcd/bmw/e46.html': ['bmw-3-series-e46-1998-2006-5x120', 'bmw-3-series-e46-m3-2000-2006-5x120', 'bmw-3-series-e46-m3-csl-2003-5x120'],
  'pcd/opel/astra.html': ['opel-vauxhall-astra-h-2004-2010-4x100', 'opel-vauxhall-astra-h-2004-2010-5x110'],
  'pcd/volvo/s70.html': ['volvo-s70-p80-1997-2000-5x108'],
  'pcd/vw/golf-5.html': ['volkswagen-golf-mk5-2003-2008-5x112']
};
const boltPages = ['pcd/bolt-pattern/5x108.html', 'pcd/bolt-pattern/5x110.html'];
for (const [file, ids] of Object.entries(modelPages)) {
  const sections = [...read(file).matchAll(/<section\b[^>]*data-pcd-record="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
  assert.deepEqual(sections.map((section) => section[1]), ids, file);
  for (const [, id, section] of sections) {
    const expected = plain(buildRecordLinks(recordById.get(id), basePath));
    const actual = [...section.matchAll(/<a href="([^"]*tire-calculator\.html\?[^"]*)" rel="([^"]+)"(?: data-preserve-url-lang)?>([^<]+)<\/a>/g)]
      .map(([, href, rel, label]) => ({ href: href.replaceAll('&amp;', '&'), label, rel }));
    assert.deepEqual(actual, expected, id);
    if (!expected.length) assert.ok(section.includes('<a href="../../tire-calculator.html">Open tire calculator</a>'), id);
    const sizesInTable = [...section.matchAll(/<td>([^<]+)<\/td>/g)]
      .map(([, label]) => parseTireSize(label))
      .filter(Boolean)
      .map(({ width, profile, rim }) => `${width}/${profile} R${rim}`);
    assert.deepEqual(new Set(actual.map((link) => link.label)), new Set(sizesInTable), id);
  }
}
for (const file of boltPages) {
  assert.ok(read(file).includes('<a href="../../tire-calculator.html">Open tire calculator</a>'));
  assert.doesNotMatch(read(file), /tire-calculator\.html\?[^"]*w1=/);
}
for (const file of [...Object.keys(modelPages), ...boltPages]) {
  const html = read(file);
  assert.match(html, /<body data-language-mode="en-only">/);
  assert.doesNotMatch(html, /<button[^>]*data-lang=/);
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    if (href.includes('tire-calculator.html')) assert.ok(href.startsWith(basePath), file);
    assert.doesNotMatch(href, /index\.html\?[^#]*(?:w1|p1|d1|j1|et1)=/i);
  }
  const pcdShortcut = [...pcd.matchAll(/<a\b[^>]*>/g)].find(([anchor]) => anchor.includes(`href="${file}"`));
  assert.ok(pcdShortcut?.[0].includes('data-no-lang'), file);
}
console.log('PASS Static links match their record and existing table, with EN-only shortcuts preserved');

for (const [file, query, scope] of [
  ['pcd/vw/golf-5.html', { w1: '195', p1: '65', d1: '15', j1: '6', et1: '47' }, /model years 2004–2006, 1\.4 petrol rated at 55 or 66 kW/],
  ['pcd/audi/a3-8p.html', { w1: '225', p1: '40', d1: '18', j1: '7.5', et1: '51' }, /66–147 kW[\s\S]*S3 and RS3 are excluded/],
  [manifest.find(({ recordId }) => recordId === 'pcd-b4-volkswagen-tiguan-iii-2026-5x112').path,
    { w1: '215', p1: '65', d1: '17' }, /MY2026 Australian 110TSI Life/]
]) {
  const html = read(file);
  const links = internalLinks(html, file).filter(({ target, url }) => target === 'tire-calculator.html' && url.searchParams.has('w1'));
  assert.deepEqual(links.map(({ url }) => Object.fromEntries(url.searchParams)), [query], file);
  assert.match(html, /tire-calculator\.html\?[^"]+" rel="nofollow" data-preserve-url-lang>/);
  assert.match(html, scope);
}
assert.doesNotMatch(read('pcd/vw/golf-5.html').match(/<section class="panel" data-pcd-record[^>]*>[\s\S]*?<\/section>/)[0], /tire-calculator\.html\?/);
console.log('PASS Golf V standard pair, Audi A3 8P accessory pair, and Tiguan Life tire-only links stay within scope');

const generatedPage = manifest.find(({ origin }) => origin === 'generated').path;
const generatedHtml = read(generatedPage);
const compareChips = internalLinks(generatedHtml, generatedPage).filter(({ target, url }) =>
  target === 'tire-calculator.html' && url.searchParams.has('w1'));
assert.ok(compareChips.length && compareChips.every(({ nofollow }) => nofollow), generatedPage);
for (const [file, html, block] of [
  ['pcd.html', pcd, 'index'],
  [generatedPage, generatedHtml, 'related']
]) {
  const links = internalLinks(managedBlock(html, block, file), file);
  assert.ok(links.length && links.every(({ nofollow }) => !nofollow), file);
  if (block === 'index') assert.ok(links.every(({ noLang }) => noLang), file);
}
console.log('PASS Generated compare chips use nofollow and clean PCD links remain followable with data-no-lang');

const calculator = read('tire-calculator.html');
assert.deepEqual(plain(vm.runInNewContext(calculator.match(/const ids = (\[[^\]]+\]);/)[1])),
  ['w1', 'p1', 'd1', 'j1', 'et1', 'w2', 'p2', 'd2', 'j2', 'et2']);
assert.ok(calculator.includes("params.get('lang')"));
assert.ok(calculator.includes("params.set('lang', lang)"));
assert.match(calculator, /id="rimFit1"[^>]*><\/p>\s*<a class="oem-hint" href="pcd.html" data-i18n="findOemSize"/);
assert.match(calculator, /<a class="action secondary" href="pcd.html" data-i18n="openPcd">/);
console.log('PASS Original panel links back to PCD and the existing calculator contracts hold');
