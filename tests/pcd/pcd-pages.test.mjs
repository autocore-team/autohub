import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { buildPagePaths, isPublishable, loadPageConfig, selectPublishableRecords } from '../../scripts/pcd/page-selection.mjs';
import { isRedirectPage, isUtilityPage } from '../../scripts/pcd/generate-pcd-pages.mjs';
import { migrationsPath } from '../../scripts/pcd/slug-migrations.mjs';
import { renderPcdPage } from '../../scripts/pcd/pcd-page-template.mjs';
import { loadPcdSource, root } from '../../scripts/pcd/validate-pcd-data.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://d3orient.com';
const { records } = loadPcdSource();
const config = loadPageConfig();
const selected = selectPublishableRecords(records, config);
const eligible = selectPublishableRecords(records, config, { limit: records.length });
assert.equal(selected.length, Math.min(config.maxPages, eligible.length));
assert.deepEqual(selectPublishableRecords([...records].reverse(), config), selected);
assert.deepEqual(selectPublishableRecords(records, config, { limit: 3 }), selected.slice(0, 3));
for (const record of selected) {
  assert.ok(['verified', 'corroborated'].includes(record.verificationStatus));
  assert.ok(record.sources.length > 0 && record.tireSizes.length > 0);
}
const sample = selected[0];
for (const patch of [
  { verificationStatus: 'legacyPending' }, { sources: [] }, { tireSizes: [] }, { boltPattern: {} },
  { centerBore: null }, { threadSize: '' }, { fastenerType: null }, { years: [] }, { market: [] }, { offset: { minEt: 40 } }, { offset: { maxEt: 40 } }
]) {
  assert.equal(isPublishable({ ...sample, ...patch }), false, JSON.stringify(patch));
}
assert.ok(isPublishable({ ...sample, offset: { minEt: 0, maxEt: 0 }, torque: null }));
console.log('PASS PCD publication requirements, deterministic ordering, batch limit and manual exclusions');

const planned = buildPagePaths(selected, config);
assert.deepEqual(buildPagePaths(selectPublishableRecords([...records].reverse(), config), config).map((entry) => entry.path), planned.map((entry) => entry.path));
const manualPaths = new Set(config.manualPages);
const generatedPaths = new Set(planned.map((entry) => entry.path));
assert.equal(generatedPaths.size, selected.length);
for (const file of generatedPaths) {
  assert.match(file, /^pcd\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\.html$/);
  assert.ok(!manualPaths.has(file));
}
const g1 = { ...sample, id: 'one', makerSlug: 'example', modelSlug: 'vehicle', generation: 'Generation / I', years: [{ from: 2000, to: 2001 }] };
const g2 = { ...g1, id: 'two', generation: 'Generation-I', years: [{ from: 2002, to: 2003 }] };
assert.deepEqual(buildPagePaths([g1, g2], config).map((entry) => entry.path), [
  'pcd/example/vehicle-generation-i-2000-2001.html',
  'pcd/example/vehicle-generation-i-2002-2003.html'
]);
assert.throws(() => buildPagePaths([g1, { ...g2, years: g1.years }], config), /path collision/);
assert.throws(() => buildPagePaths([{ ...g1, makerSlug: '..' }], config), /Invalid PCD page slug/);
assert.throws(() => buildPagePaths([{ ...g1, makerSlug: 'vw', modelSlug: 'golf', generation: '5' }], config), /path collision/);
const configuredFixture = [
  { ...g1, makerSlug: 'vw', modelSlug: 'golf', generation: '5', id: 'manual' },
  { ...g1, makerSlug: 'abarth', id: 'unlisted' },
  { ...g1, makerSlug: 'bmw', generation: 'A', id: 'bmw' },
  { ...g1, makerSlug: 'volkswagen', generation: 'a', id: 'lowercase' },
  { ...g1, makerSlug: 'volkswagen', generation: 'Z', id: 'uppercase' }
];
assert.deepEqual(selectPublishableRecords(configuredFixture, config).map(({ id }) => id), ['uppercase', 'lowercase', 'bmw', 'unlisted']);
assert.deepEqual(buildPagePaths([g1, { ...g2, years: g1.years, boltPattern: { holes: 5, diameterMm: 112 } }], config).map((entry) => entry.path), [
  'pcd/example/vehicle-generation-i-2000-2001-' + g1.boltPattern.holes + 'x' + String(g1.boltPattern.diameterMm).replace('.', '-') + '.html',
  'pcd/example/vehicle-generation-i-2000-2001-5x112.html'
]);
console.log('PASS Lowercase ASCII paths, year suffixes and unresolved collision rejection');

const template = read('pcd/bmw/e46.html');
const header = template.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const footer = template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)[0];
const linkContext = { window: {}, URLSearchParams };
vm.runInNewContext(read('assets/js/tire-size-links.js'), linkContext);
const { buildRecordLinks } = linkContext.window.AUTOHUB_TIRE_LINKS;
const navOrder = ['index.html', 'tire-calculator.html', 'pcd.html', 'fuel.html', 'diagnostics.html', 'engines.html', 'oil-guide.html', 'guides.html'];
const titles = new Set();
const descriptions = new Set();
for (const { path: file, record } of planned) {
  const html = read(file);
  const canonical = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  assert.deepEqual(canonical.map((match) => match[1]), [`${origin}/${file}`]);
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  const description = html.match(/<meta name="description" content="([^"]+)">/)[1];
  assert.ok(!titles.has(title) && !descriptions.has(description), file);
  titles.add(title);
  descriptions.add(description);
  assert.match(html, /<h1>[^<]+ \(.*\) wheel fitment<\/h1>/);
  assert.ok(html.includes('<meta name="robots" content="index, follow">'));
  assert.ok(html.includes('<link rel="icon" type="image/svg+xml" href="../../favicon.svg">'));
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
  const hrefs = [...html.matchAll(/href="([^"]*tire-calculator\.html\?[^"]+)"/g)].map((match) => match[1].replaceAll('&amp;', '&'));
  const expectedLinks = buildRecordLinks(record, '../../tire-calculator.html', undefined, { documentedOnly: true });
  assert.deepEqual(hrefs, Array.from(expectedLinks, ({ href }) => href), file);
  if (hrefs.some((href) => !new URL(href, origin).searchParams.has('et1'))) {
    assert.match(html, /calculator (?:shows its default rim width and offset|defaults for rim width and offset)/);
    assert.match(html, /tire-calculator\.html\?[^"]+" rel="nofollow" data-preserve-url-lang/);
  }
  if (file === 'pcd/volkswagen/tiguan-iii.html') {
    assert.deepEqual(hrefs, ['../../tire-calculator.html?w1=215&p1=65&d1=17']);
    assert.match(html, /Compare these sizes<\/h2>\s*<p[^>]*>The link passes only the tire size\./);
    assert.match(html, /MY2026 Australian 110TSI Life has 17 × 7 in Venezia wheels/);
    assert.doesNotMatch(html, /6\.5J|ET 38/);
  }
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
const fixtureHtml = renderPcdPage(fixture, { pagePath: 'pcd/fixture/model-generation.html', shell: { header, footer } });
assert.doesNotMatch(fixtureHtml, /<script>alert|href="javascript:/i);
assert.ok(fixtureHtml.includes('&lt;script&gt;alert(&quot;fixture&quot;)&lt;/script&gt;'));
assert.doesNotMatch(fixtureHtml, /Tightening torque/);
console.log('PASS Data escaping, safe source URLs and missing-torque omission');

function listHtml(directory) {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const file = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return listHtml(file);
    return entry.isFile() && entry.name.endsWith('.html') ? [file] : [];
  });
}

const manifestFile = 'data/pcd/pages-manifest.json';
const manifestData = JSON.parse(read(manifestFile));
assert.equal(manifestData.schemaVersion, 1);
assert.equal(manifestData.batch, config.batch);
const manifest = manifestData.pages;
assert.deepEqual(manifest.filter(({ recordId }) => recordId === 'audi-a3-8p-base-2003-2013-5x112'), [{
  path: 'pcd/audi/a3-8p.html', origin: 'manual', recordId: 'audi-a3-8p-base-2003-2013-5x112', catalogOnly: true
}]);
assert.deepEqual(manifest.map((entry) => entry.path), [...manualPaths, ...generatedPaths].sort());
assert.deepEqual(manifest.filter((entry) => entry.origin === 'manual').map((entry) => entry.path), [...manualPaths].sort());
const plannedByPath = new Map(planned.map(({ path, record }) => [path, record]));
for (const entry of manifest.filter((entry) => entry.origin === 'generated')) {
  const record = plannedByPath.get(entry.path);
  assert.ok(record);
  assert.equal(entry.recordId, record.id);
  assert.equal(entry.verificationStatus, record.verificationStatus);
}
const ledger = JSON.parse(read(migrationsPath));
const redirects = ledger.migrations.map(({ from }) => from);
assert.deepEqual(listHtml('pcd').sort(), [...manifest.map((entry) => entry.path), ...redirects].sort());
const locations = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const children = ['sitemap-core.xml', 'sitemap-pcd.xml', 'sitemap-engines.xml', 'sitemap-i18n.xml'];
assert.match(read('sitemap.xml'), /<sitemapindex\b/);
assert.deepEqual(locations(read('sitemap.xml')), children.map((file) => `${origin}/${file}`));
const sitemapUrls = children.flatMap((file) => locations(read(file)));
const contentPages = listHtml('.').filter((file) => {
  const html = read(file);
  return !isUtilityPage(html) && !isRedirectPage(html);
});
const canonicals = contentPages.map((file) => read(file).match(/<link rel="canonical" href="([^"]+)"/)[1]);
assert.deepEqual(sitemapUrls.sort(), canonicals.sort());
assert.deepEqual(locations(read(children[1])), manifest.map((entry) => `${origin}/${entry.path}`));
assert.ok(sitemapUrls.every((url) => new URL(url).origin === origin && !url.includes('?lang=')));
console.log('PASS Manifest and indexed sitemap contents match the site canonicals');

const tempParent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(tempParent, 'autohub-pcd-pages-'));
const script = 'scripts/pcd/generate-pcd-pages.mjs';
const dependencies = [
  script, 'scripts/pcd/validate-pcd-data.mjs', 'scripts/pcd/page-selection.mjs', 'scripts/pcd/pcd-page-template.mjs', 'data/pcd/pages.config.json', 'favicon.svg',
  'data/pcd/source/vehicles.json', 'data/pcd/source/schema.json',
  'assets/js/pcd-security.js', 'assets/js/tire-size-links.js', 'scripts/site-sitemaps.mjs',
  'scripts/site/link-graph.mjs', 'scripts/site/seo-head.mjs', 'scripts/engines/engine-page-selection.mjs', 'scripts/engines/lib.mjs',
  'scripts/pcd/page-names.mjs', 'scripts/pcd/slug-migrations.mjs', migrationsPath, manifestFile,
  'assets/js/engine-search-core.js',
  'data/engines/pages-manifest.json', 'sitemap-engines.xml',
  'data/i18n/pages-manifest.json', 'sitemap-i18n.xml',
  ...manualPaths, ...redirects, ...contentPages.filter((file) => !file.startsWith('pcd/') && !file.startsWith('engines/'))
];
const outputPaths = [...generatedPaths, manifestFile, migrationsPath, 'sitemap.xml', ...children];
const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: temp, encoding: 'utf8' });
try {
  for (const file of dependencies) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  fs.writeFileSync(path.join(temp, 'utility.html'), '<meta content="noindex, nofollow" name="robots">');
  const protectedBytes = () => [...manualPaths, ...redirects].map((file) => fs.readFileSync(path.join(temp, file)));
  const before = protectedBytes();
  run();
  assert.deepEqual(protectedBytes(), before);
  for (const file of outputPaths) assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
  run();
  assert.deepEqual(protectedBytes(), before);
  assert.match(run('--check'), /up to date/);
  for (const file of outputPaths) assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);

  const [move, ...retained] = ledger.migrations;
  const previous = manifest.map((entry) => entry.path === move.to ? { ...entry, path: move.from } : entry);
  const legacy = path.join(temp, move.from);
  const original = fs.readFileSync(path.join(temp, move.to));
  fs.writeFileSync(legacy, original);
  fs.writeFileSync(path.join(temp, manifestFile), JSON.stringify({ ...manifestData, pages: previous }));
  fs.writeFileSync(path.join(temp, migrationsPath), JSON.stringify({ ...ledger, migrations: retained }));
  run();
  assert.deepEqual(fs.readFileSync(legacy), original, 'Page generator must leave the published legacy page for the stub writer.');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(temp, migrationsPath), 'utf8')), ledger);
  const drift = path.join(temp, children[1]);
  fs.appendFileSync(drift, '\n');
  const check = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(check.status, 1, check.error?.message);
  assert.match(check.stderr, /sitemap-pcd\.xml/);

  const obsoletePath = 'pcd/volkswagen/obsolete.html';
  fs.copyFileSync(path.join(temp, planned[0].path), path.join(temp, obsoletePath));
  fs.writeFileSync(path.join(temp, manifestFile), JSON.stringify({ ...manifestData, pages: [...manifest, { path: obsoletePath, origin: 'generated' }] }));
  const orphanCheck = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(orphanCheck.status, 1, orphanCheck.error?.message);
  assert.match(orphanCheck.stderr, /pcd\/volkswagen\/obsolete\.html/);
  run();
  assert.ok(!fs.existsSync(path.join(temp, obsoletePath)));
  assert.match(run('--check'), /up to date/);

  const [unpaired, paired, unsupported] = planned.filter(({ path }) => path !== 'pcd/volkswagen/tiguan-iii.html');
  const sourcePath = path.join(temp, 'data/pcd/source/vehicles.json');
  const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  const tire = { size: '205/55R16', position: 'all' };
  const wheel = { diameterIn: 16, widthIn: 7, offsetEt: 42, position: 'all' };
  for (const { record } of [unpaired, paired, unsupported]) {
    const target = source.records.find(({ id }) => id === record.id);
    const tireSource = target.sources.find(({ fields }) => fields.includes('tireSizes'));
    target.tireSizes = [tire];
    target.wheelSizes = [{ diameterIn: 16, widthIn: 6.5, offset: { minEt: 45, maxEt: 45 } }];
    target.fitments = record.id === paired.record.id
      ? [{ id: 'test-documented-pair', tire, wheel, sourceRefs: [tireSource.id] }]
      : [];
    if (record.id === unsupported.record.id) {
      for (const entry of target.sources) entry.fields = entry.fields.filter((field) => field !== 'tireSizes');
    }
  }
  fs.writeFileSync(sourcePath, JSON.stringify(source));
  run();
  for (const [page, expectedQuery, note] of [
    [unpaired, { w1: '205', p1: '55', d1: '16' }, /default rim width and offset/],
    [paired, { w1: '205', p1: '55', d1: '16', j1: '7', et1: '42' }, null],
    [unsupported, {}, /No documented tire size is available for prefill/]
  ]) {
    const html = fs.readFileSync(path.join(temp, page.path), 'utf8');
    const comparison = html.match(/<h2>Compare these sizes<\/h2>([\s\S]*?)<\/section>/)[1];
    const links = [...comparison.matchAll(/href="([^"]*tire-calculator\.html[^"]*)"[^>]* data-preserve-url-lang>/g)];
    assert.equal(links.length, 1, page.path);
    const url = new URL(links[0][1].replaceAll('&amp;', '&'), origin);
    assert.deepEqual(Object.fromEntries(url.searchParams), expectedQuery, page.path);
    if (note) assert.match(comparison, note, page.path);
    else assert.doesNotMatch(comparison, /default rim width and offset/, page.path);
  }
  console.log('PASS Generated HTML distinguishes matched diameter, sourced tire-wheel pair and unsupported tire size');
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), tempParent);
  assert.match(path.basename(cleanup), /^autohub-pcd-pages-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS Clean generation and regeneration are byte-stable, utility pages stay out, and --check detects drift');
