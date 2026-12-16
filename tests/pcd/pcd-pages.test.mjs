import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { batchLimit, buildPagePaths, isPublishable, manualPages, selectPublishableRecords } from '../../scripts/pcd/page-selection.mjs';
import { isUtilityPage, renderPcdPage } from '../../scripts/pcd/generate-pcd-pages.mjs';
import { loadPcdSource, root } from '../../scripts/pcd/validate-pcd-data.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://d3orient.com';
const { records } = loadPcdSource();
const selected = selectPublishableRecords(records);
const eligible = selectPublishableRecords(records, { limit: records.length });
const manualIds = new Set(manualPages.flatMap(({ recordIds }) => recordIds));
assert.equal(selected.length, Math.min(batchLimit, eligible.length));
assert.deepEqual(selectPublishableRecords([...records].reverse()), selected);
assert.deepEqual(selectPublishableRecords(records, { limit: 3 }), selected.slice(0, 3));
for (const record of selected) {
  assert.ok(['verified', 'corroborated'].includes(record.verificationStatus));
  assert.ok(record.sources.length > 0 && record.tireSizes.length > 0);
  assert.ok(!manualIds.has(record.id));
}
const sample = selected[0];
for (const patch of [
  { verificationStatus: 'legacyPending' }, { sources: [] }, { tireSizes: [] }, { boltPattern: {} },
  { centerBore: null }, { threadSize: '' }, { offset: { minEt: 40 } }, { offset: { maxEt: 40 } }
]) {
  assert.equal(isPublishable({ ...sample, ...patch }), false, JSON.stringify(patch));
}
assert.ok(isPublishable({ ...sample, offset: { minEt: 0, maxEt: 0 }, torque: null }));
console.log('PASS PCD publication requirements, deterministic ordering, batch limit and manual exclusions');

const planned = buildPagePaths(selected);
const manualPaths = new Set(manualPages.map((entry) => entry.path));
const generatedPaths = new Set(planned.map((entry) => entry.path));
assert.equal(generatedPaths.size, selected.length);
for (const file of generatedPaths) {
  assert.match(file, /^pcd\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\.html$/);
  assert.ok(!manualPaths.has(file));
}
const g1 = { ...sample, id: 'one', makerSlug: 'example', modelSlug: 'vehicle', generation: 'Génération / I', years: [{ from: 2000, to: 2001 }] };
const g2 = { ...g1, id: 'two', generation: 'Generation-I', years: [{ from: 2002, to: 2003 }] };
assert.deepEqual(buildPagePaths([g1, g2]).map((entry) => entry.path), [
  'pcd/example/vehicle-generation-i-2000-2001.html',
  'pcd/example/vehicle-generation-i-2002-2003.html'
]);
assert.throws(() => buildPagePaths([g1, { ...g2, years: g1.years }]), /path collision/);
assert.throws(() => buildPagePaths([{ ...g1, makerSlug: '..' }]), /Invalid PCD page slug/);
assert.throws(() => buildPagePaths([{ ...g1, makerSlug: 'vw', modelSlug: 'golf', generation: '5' }]), /path collision/);
console.log('PASS Lowercase ASCII paths, year suffixes and unresolved collision rejection');

const template = read('pcd/bmw/e46.html');
const header = template.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const footer = template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
const linkContext = { window: {}, URLSearchParams };
vm.runInNewContext(read('assets/js/tire-size-links.js'), linkContext);
const { buildRecordLinks } = linkContext.window.AUTOHUB_TIRE_LINKS;
const navOrder = ['index.html', 'tire-calculator.html', 'pcd.html', 'fuel.html', 'diagnostics.html', 'engines.html', 'oil-guide.html', 'guides.html'];
for (const { path: file, record } of planned) {
  const html = read(file);
  const canonical = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  assert.deepEqual(canonical.map((match) => match[1]), [`${origin}/${file}`]);
  assert.ok(html.includes('<body data-language-mode="en-only">'));
  assert.doesNotMatch(html, /data-lang=/);
  assert.ok(html.includes(header), `Header differs from ${file}`);
  assert.ok(html.includes(footer), `Footer differs from ${file}`);
  const nav = html.match(/<nav class="site-primary-nav"[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...nav.matchAll(/href="\.\.\/\.\.\/([^"]+)"/g)].map((match) => match[1]), navOrder);
  assert.match(nav, /<a href="\.\.\/\.\.\/pcd\.html" class="active" aria-current="page"/);
  assert.ok(html.includes(`<main data-pcd-record="${record.id}">`));
  assert.match(html, /<span class="badge (?:verified|corroborated)">(?:Verified|Corroborated)<\/span>/);
  if (record.lastVerifiedAt) assert.ok(html.includes(`<time datetime="${record.lastVerifiedAt}">${record.lastVerifiedAt}</time>`));
  assert.match(html, /<a href="https:\/\/[^"]+" rel="nofollow noopener">/);
  const expectedLinks = buildRecordLinks(record, '../../tire-calculator.html').map(({ href }) => href);
  const hrefs = [...html.matchAll(/href="([^"]*tire-calculator\.html\?[^"]+)"/g)].map((match) => match[1].replaceAll('&amp;', '&'));
  assert.ok(hrefs.length > 0);
  assert.deepEqual(hrefs, Array.from(expectedLinks));
  const declaredBolt = `pcd/bolt-pattern/${record.boltPattern.holes}x${record.boltPattern.diameterMm}.html`;
  assert.equal(html.includes(`href="../${declaredBolt.slice('pcd/'.length)}"`), fs.existsSync(path.join(root, declaredBolt)));
}
console.log('PASS Generated HTML uses the shared EN-only shell, canonical, verification badge, and source-matched chips');

const marker = '<script>alert("fixture")</script>';
const fixture = {
  ...sample,
  model: marker,
  torque: null,
  notes: [{ language: 'en', text: marker }],
  sources: [
    { ...sample.sources[0], title: marker },
    { ...sample.sources[1], url: 'javascript:alert("fixture")', title: marker }
  ]
};
const fixtureHtml = renderPcdPage(fixture, 'pcd/fixture/model-generation.html');
assert.doesNotMatch(fixtureHtml, /<script>alert|href="javascript:/i);
assert.ok(fixtureHtml.includes('&lt;script&gt;alert(&quot;fixture&quot;)&lt;/script&gt;'));
assert.match(fixtureHtml, /<th scope="row">Tightening torque<\/th><td>Not verified<\/td>/);
console.log('PASS Data is escaped, unsafe source URLs are omitted and missing torque is explicit');

function listHtml(directory) {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const file = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return listHtml(file);
    return entry.isFile() && entry.name.endsWith('.html') ? [file] : [];
  });
}

const manifestFile = 'data/pcd/pages-manifest.json';
const manifest = JSON.parse(read(manifestFile));
assert.deepEqual(manifest.map((entry) => entry.path), [...manualPaths, ...generatedPaths].sort());
assert.deepEqual(manifest.filter((entry) => entry.mode === 'manual').map((entry) => entry.path), [...manualPaths].sort());
const plannedByPath = new Map(planned.map(({ path, record }) => [path, record]));
for (const entry of manifest.filter((entry) => entry.mode === 'generated')) {
  const record = plannedByPath.get(entry.path);
  assert.ok(record);
  assert.equal(entry.recordId, record.id);
  assert.equal(entry.verificationStatus, record.verificationStatus);
  assert.equal(entry.lastVerifiedAt, record.lastVerifiedAt);
}
assert.deepEqual(listHtml('pcd').sort(), manifest.map((entry) => entry.path));
const locations = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const children = ['sitemap-core.xml', 'sitemap-pcd.xml'];
assert.match(read('sitemap.xml'), /<sitemapindex\b/);
assert.deepEqual(locations(read('sitemap.xml')), children.map((file) => `${origin}/${file}`));
const sitemapUrls = children.flatMap((file) => locations(read(file)));
const contentPages = listHtml('.').filter((file) => !isUtilityPage(read(file)));
const canonicals = contentPages.map((file) => read(file).match(/<link rel="canonical" href="([^"]+)"/)[1]);
assert.deepEqual(sitemapUrls.sort(), canonicals.sort());
assert.deepEqual(locations(read(children[1])), manifest.map((entry) => `${origin}/${entry.path}`));
assert.ok(sitemapUrls.every((url) => new URL(url).origin === origin && !url.includes('?lang=')));
console.log('PASS Manifest and indexed sitemap contents match the site canonicals');

const tempParent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(tempParent, 'autohub-pcd-pages-'));
const script = 'scripts/pcd/generate-pcd-pages.mjs';
const dependencies = [
  script, 'scripts/pcd/validate-pcd-data.mjs', 'scripts/pcd/page-selection.mjs',
  'data/pcd/source/vehicles.json', 'data/pcd/source/schema.json',
  'assets/js/pcd-security.js', 'assets/js/tire-size-links.js',
  ...manualPaths, ...contentPages.filter((file) => !file.startsWith('pcd/'))
];
const outputPaths = [...generatedPaths, manifestFile, 'sitemap.xml', ...children];
const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: temp, encoding: 'utf8' });
try {
  for (const file of dependencies) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  fs.writeFileSync(path.join(temp, 'utility.html'), '<meta content="noindex, nofollow" name="robots">');
  run();
  for (const file of outputPaths) assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
  run();
  assert.match(run('--check'), /up to date/);
  for (const file of outputPaths) assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
  const drift = path.join(temp, children[1]);
  fs.appendFileSync(drift, '\n');
  const check = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(check.status, 1, check.error?.message);
  assert.match(check.stderr, /sitemap-pcd\.xml/);

  const obsoletePath = 'pcd/abarth/obsolete.html';
  fs.copyFileSync(path.join(temp, planned[0].path), path.join(temp, obsoletePath));
  fs.writeFileSync(path.join(temp, manifestFile), JSON.stringify([...manifest, { path: obsoletePath, mode: 'generated' }]));
  const orphanCheck = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(orphanCheck.status, 1, orphanCheck.error?.message);
  assert.match(orphanCheck.stderr, /pcd\/abarth\/obsolete\.html/);
  run();
  assert.ok(!fs.existsSync(path.join(temp, obsoletePath)));
  assert.match(run('--check'), /up to date/);
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), tempParent);
  assert.match(path.basename(cleanup), /^autohub-pcd-pages-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS Clean generation and regeneration are byte-stable, utility pages stay out, and --check detects drift');
