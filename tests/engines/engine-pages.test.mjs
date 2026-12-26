import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT_DIR, REGIONS, readSourceData, loadBrowserGlobal } from '../../scripts/engines/lib.mjs';
import { loadEnginePageConfig, selectEnginePages, publicationIssue, resolvePagePaths, buildEngineRoutes, referencedSources, searchCore } from '../../scripts/engines/engine-page-selection.mjs';
import { readEngineShell, readManualRoutes } from '../../scripts/engines/generate-engine-pages.mjs';
import { renderEnginePage } from '../../scripts/engines/engine-page-template.mjs';
import { htmlFiles, isRedirectPage, isUtilityPage, publicOrigin, sitemapChildren } from '../../scripts/site-sitemaps.mjs';

const read = (file) => fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
const config = loadEnginePageConfig();
const { records } = readSourceData();
const { selected } = selectEnginePages(records, config);
const expectedPaths = selected.map((entry) => entry.path);
assert.deepEqual(selectEnginePages([...records].reverse(), config).selected.map((entry) => entry.path), expectedPaths);
assert.equal(selected.length, Math.min(config.maxPages, selectEnginePages(records, { ...config, maxPages: records.length }).selected.length));
const manifest = JSON.parse(read('data/engines/pages-manifest.json'));
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.batch, config.batch);
const planned = new Map(selected.map((entry) => [entry.path, entry]));
assert.deepEqual(manifest.pages.map((entry) => entry.path), [...expectedPaths, ...config.manualPages.map((entry) => entry.path)].sort());
assert.deepEqual(htmlFiles(ROOT_DIR, 'engines').sort(), manifest.pages.map((entry) => entry.path));
const generated = manifest.pages.filter((entry) => entry.origin === 'generated');
const manual = manifest.pages.filter((entry) => entry.origin === 'manual');
assert.deepEqual(manual, [{ path: 'engines/volvo-b5202.html', recordId: 'volvo-b5202s', origin: 'manual', localized: true }]);
for (const entry of generated) {
  const record = planned.get(entry.path).record;
  assert.equal(record.id, entry.recordId);
  assert.equal(record.regionKey, entry.region);
  assert.equal(record.verification.status, 'verified');
  assert.equal(entry.verificationStatus, 'verified');
  assert.equal(entry.localized, false);
  assert.equal(publicationIssue(record), null, record.id);
  assert.notEqual(record.id, 'volvo-b5202s');
  assert.match(entry.path, /^engines\/[a-z0-9]+(?:-[a-z0-9]+)+\.html$/);
}
assert.equal(new Set(expectedPaths).size, generated.length);
console.log('PASS Engine publication policy, manifest alignment, manual exclusion and deterministic page paths');

const fixture = structuredClone(selected[0].record);
const official = records.find((record) => record.identity?.type === 'officialPublicDesignation');
assert.ok(official);
assert.match(publicationIssue({ ...official, identity: { ...official.identity, review: undefined } }), /identity/);
for (const record of [
  { ...fixture, code: '', identity: undefined },
  { ...fixture, displacement: '' },
  { ...fixture, performance: { torqueNm: fixture.performance.torqueNm } },
  { ...fixture, verification: { ...fixture.verification, status: 'corroborated' } },
  { ...fixture, verification: { ...fixture.verification, sourceRefs: ['missing'] } },
  { ...fixture, verification: { ...fixture.verification, scope: { ...fixture.verification.scope, markets: [] } } }
]) assert.ok(publicationIssue(record));

const collision = { record: { ...fixture, id: 'one', displacement: '1,998 cc' }, stem: 'engines/test-test' };
const collisionTwo = { ...collision, record: { ...collision.record, id: 'two' } };
const paths = resolvePagePaths([collision, collisionTwo], []);
const { from, to } = fixture.verification.scope.years;
assert.deepEqual(paths.map((entry) => entry.path), [
  `engines/test-test-1998-${from}-${to}-one.html`, `engines/test-test-1998-${from}-${to}-two.html`
]);
assert.throws(() => resolvePagePaths([collision, collision], []), /collision/);
assert.throws(() => resolvePagePaths([collision], ['engines/test-test.html']), /collision/);
console.log('PASS Eligibility rejects missing fields and collision rules preserve distinct records after displacement and year suffixes');

const labels = { petrol: 'Petrol', diesel: 'Diesel' };
const shell = readEngineShell();
const pagePath = 'engines/test-fixture.html';
const ctx = { pagePath, shell, labels };
const html = renderEnginePage({ ...fixture, injectionKey: undefined }, ctx);
assert.ok(html.includes(`<link rel="canonical" href="${publicOrigin}/${pagePath}">`));
assert.match(html, /<h1>[^<]+<\/h1>/);
assert.match(html, /<section class="panel" id="applications">[\s\S]*?<tbody>\s*<tr><td>[^<]+/);
assert.match(html, /<span class="badge verified">Verified<\/span>/);
assert.match(html, /rel="nofollow noopener"/);
assert.doesNotMatch(html, /id="oil"|<th scope="row">Injection<\/th>/);
for (const [field, unit] of [['powerKw', 'kW'], ['torqueNm', 'Nm']]) {
  const { min, max } = fixture.performance[field];
  assert.ok(html.includes(`${min === max ? min : `${min}–${max}`} ${unit}`));
}
assert.match(renderEnginePage(fixture, { ...ctx, oilLinks: [{ id: 'real-oil-record', label: 'Oil record' }] }),
  /href="\.\.\/oil-guide\.html\?engine=real-oil-record"/);
const poison = '<script>alert("fixture")</script>';
const escapedFixture = { ...fixture, maker: poison, verification: { ...fixture.verification,
  sources: fixture.verification.sources.map((source) => ({ ...source, title: poison })) } };
const escaped = renderEnginePage(escapedFixture, ctx);
assert.doesNotMatch(escaped, /<script>alert/);
assert.ok(escaped.includes('&lt;script&gt;alert(&quot;fixture&quot;)&lt;/script&gt;'));
console.log('PASS Recorded power, torque, scope and sources render safely, with honest optional sections');

const searchHtml = read('engines.html');
const manualRoutes = readManualRoutes(searchHtml);
for (const script of ['data/engines/engine-pages.js', 'assets/js/engine-search-core.js']) {
  assert.ok(searchHtml.includes(`<script src="${script}?v=20261226-2"></script>`), script);
}
const routeCode = read('data/engines/engine-pages.js');
const { AUTOHUB_ENGINE_PAGES: actualRoutes, AUTOHUB_ENGINE_PAGES_BY_RECORD_ID: actualRoutesById } = loadBrowserGlobal(routeCode).window;
const { routes, routesByRecordId, ambiguous } = buildEngineRoutes(selected, records, manualRoutes);
assert.deepEqual({ ...actualRoutes }, { ...routes });
assert.deepEqual({ ...actualRoutesById }, routesByRecordId);
assert.deepEqual({ ...actualRoutesById }, Object.fromEntries(generated.map(({ recordId, path }) => [recordId, path])));
assert.ok(Object.keys(routes).length > 0);
assert.ok(Object.keys(routes).every((key) => /^[a-z0-9-]+$/.test(key) && !Object.hasOwn(manualRoutes, key)));
assert.ok(ambiguous.every((key) => !Object.hasOwn(actualRoutes, key)));
const publishedById = new Map(manifest.pages.map((entry) => [entry.recordId, entry]));
const resolve = (record) => searchCore.pagePathForRecord(record, manualRoutes, actualRoutes, actualRoutesById);
for (const record of records) {
  const expected = publishedById.get(record.id);
  const route = resolve(record);
  if (!expected) assert.equal(route, null, record.id);
  else assert.deepEqual({ ...route }, { path: expected.path, localized: expected.localized }, record.id);
}
for (const id of ['bmw-n47', 'bmw-n57']) {
  const record = records.find((item) => item.id === id);
  assert.ok(record, id);
  assert.equal(resolve(record), null, id);
}
for (const [code, count] of [['B48B20', 2], ['B57D30', 3], ['M176 DE40', 2]]) {
  const implementations = records.filter((record) => record.code === code && publishedById.has(record.id));
  assert.equal(implementations.length, count, code);
  assert.equal(new Set(implementations.map((record) => resolve(record).path)).size, count, code);
  assert.ok(ambiguous.includes(searchCore.pageKey(code)), code);
}
const mercedes = records.find(({ id }) => id === 'mercedes-m111-983');
assert.equal(searchCore.pagePathForRecord(mercedes, manualRoutes, actualRoutes)?.path, 'engines/mercedes-benz-m111983.html');
const volvo = records.find(({ id }) => id === 'volvo-b5202s');
assert.deepEqual({ ...searchCore.pagePathForRecord(volvo, manualRoutes, actualRoutes, {
  ...actualRoutesById, [volvo.id]: 'engines/unused-generated-route.html'
}) }, { path: 'engines/volvo-b5202.html', localized: true });
const titles = new Set(), descriptions = new Set(), headings = new Set();
for (const entry of generated) {
  const html = read(entry.path);
  assert.equal(html.match(/<main data-engine-record="([^"]+)">/)?.[1], entry.recordId, entry.path);
  assert.ok(html.includes('<body data-language-mode="en-only">'));
  assert.ok(html.includes('<link rel="icon" type="image/svg+xml" href="../favicon.svg">'));
  assert.doesNotMatch(html, /data-lang=|id="(?:problems|maintenance|tuning|reliability)"/);
  for (const [seen, pattern] of [
    [titles, /<title>([^<]+)<\/title>/], [descriptions, /<meta name="description" content="([^"]+)"/],
    [headings, /<h1>([^<]+)<\/h1>/]
  ]) {
    const text = html.match(pattern)?.[1];
    assert.ok(text && !seen.has(text), entry.path);
    seen.add(text);
  }
  for (const source of referencedSources(planned.get(entry.path).record)) {
    assert.ok(html.includes(new URL(source.url).href.replaceAll('&', '&amp;')), entry.path);
  }
}
console.log(`PASS All ${generated.length} generated routes match their record markers, with ambiguous keys excluded and manual priority preserved`);

const locations = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert.deepEqual(locations(read('sitemap.xml')), sitemapChildren.map((child) => `${publicOrigin}/${child}`));
const indexed = sitemapChildren.flatMap((child) => locations(read(child)));
assert.equal(new Set(indexed).size, indexed.length);
assert.ok(indexed.every((url) => new URL(url).origin === publicOrigin && !new URL(url).search));
const canonicals = htmlFiles(ROOT_DIR).map(read).filter((html) => !isUtilityPage(html) && !isRedirectPage(html))
  .map((html) => html.match(/<link rel="canonical" href="([^"]+)"/)[1]);
assert.deepEqual(indexed.sort(), canonicals.sort());

const tempParent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(tempParent, 'autohub-engine-pages-'));
const script = 'scripts/engines/generate-engine-pages.mjs';
const dependencies = [
  script, 'scripts/engines/lib.mjs', 'scripts/engines/engine-page-selection.mjs', 'scripts/engines/engine-page-template.mjs',
  'scripts/engines/validate-engine-data.mjs', 'scripts/engines/additional-fitments.mjs', 'scripts/engines/verification-policy.mjs',
  'scripts/oil/validate.mjs', 'scripts/oil/evidence.mjs', 'scripts/oil/document-evidence.mjs',
  'scripts/site/link-graph.mjs', 'scripts/site/seo-head.mjs', 'scripts/site-sitemaps.mjs',
  'scripts/pcd/page-names.mjs',
  'assets/js/engine-search-core.js', 'assets/js/pcd-security.js',
  'data/oil/canonical.json', 'data/engine-oil-links.js', 'oil-data.js', 'data/engines/pages.config.json',
  'data/engines/source/schema.json', ...REGIONS.map((region) => `data/engines/source/regions/${region}.json`),
  'data/pcd/pages-manifest.json', 'data/i18n/pages-manifest.json', 'sitemap-i18n.xml',
  ...htmlFiles(ROOT_DIR).filter((file) => !expectedPaths.includes(file))
];
const outputPaths = [...expectedPaths, 'data/engines/pages-manifest.json', 'data/engines/engine-pages.js', 'sitemap.xml', ...sitemapChildren];
try {
  for (const file of dependencies) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(ROOT_DIR, file), target);
  }
  const manualBytes = () => manual.map(({ path: file }) => fs.readFileSync(path.join(temp, file)));
  const before = manualBytes();
  execFileSync(process.execPath, [script], { cwd: temp, encoding: 'utf8' });
  assert.deepEqual(manualBytes(), before);
  for (const file of outputPaths) {
    assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(ROOT_DIR, file)), file);
  }
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), tempParent);
  assert.match(path.basename(cleanup), /^autohub-engine-pages-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS Sitemap parity, clean generation produces the committed bytes, and manual pages remain byte-identical');
