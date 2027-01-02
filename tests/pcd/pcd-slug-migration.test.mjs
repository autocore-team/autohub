import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildPagePaths } from '../../scripts/pcd/page-selection.mjs';
import { formatPcdIdentity, generationPart, modelPart, slugifyPart } from '../../scripts/pcd/page-names.mjs';
import { migrationsPath, planSlugMigrations, validateSlugMigrations } from '../../scripts/pcd/slug-migrations.mjs';
import { registryPath } from '../../scripts/pcd/url-registry.mjs';
import { crawlableLinks } from '../../scripts/site/link-graph.mjs';
import { decodeHtml, readHead } from '../../scripts/site/seo-head.mjs';
import { htmlFiles, isRedirectPage, isUtilityPage, publicOrigin, sitemapChildren } from '../../scripts/site-sitemaps.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const manifestPath = 'data/pcd/pages-manifest.json';
const manifest = JSON.parse(read(manifestPath)).pages;
const ledger = JSON.parse(read(migrationsPath));
const migrations = validateSlugMigrations(ledger, manifest);
const paths = new Set(manifest.map(({ path }) => path));
assert.equal(paths.size, manifest.length);
assert.ok(paths.size >= 127);
for (const file of paths) {
  const [, maker, slug] = file.match(/^pcd\/([a-z0-9-]+)\/([a-z0-9-]+)\.html$/) ?? [];
  assert.ok(maker && slug, file);
  assert.doesNotMatch(file, /\d{8}/);
  assert.ok(!`-${slug}-`.includes(`-${maker}-`), file);
  assert.ok(fs.existsSync(path.join(root, file)), file);
}
assert.equal(slugifyPart(' B1__facelift '), 'b1-facelift');
assert.equal(slugifyPart('1991-1995'), '1991-1995');
assert.equal(modelPart('Audi', 'Audi_100'), '100');
assert.equal(modelPart('audi', 'audi-'), 'audi');
assert.equal(modelPart('land-rover', 'land-rover-discovery'), 'discovery');
assert.equal(generationPart('1991–1995'), '1991-1995');
assert.equal(generationPart('1991 .. 1995'), '1991-1995');
assert.equal(generationPart('2022–present'), '2022-present');
console.log(`PASS All ${paths.size} published PCD paths pass charset, maker, year and uniqueness rules`);

const base = { id: 'fixture', maker: 'Audi', makerSlug: 'audi', model: '80', modelSlug: 'audi-80',
  generation: 'B5', years: [{ from: 1991, to: 1995 }], boltPattern: { holes: 4, diameterMm: 108 } };
const overlap = { ...base, id: 'fixture-other', years: [{ from: 1996, to: 1999 }] };
const config = { manualPages: [] };
assert.deepEqual(buildPagePaths([base, overlap], config).map(({ path }) => path), [
  'pcd/audi/80-b5-1991-1995.html', 'pcd/audi/80-b5-1996-1999.html'
]);
assert.deepEqual(buildPagePaths([base, { ...overlap, years: base.years, boltPattern: { holes: 5, diameterMm: 112 } }], config)
  .map(({ path }) => path), ['pcd/audi/80-b5-1991-1995-4x108.html', 'pcd/audi/80-b5-1991-1995-5x112.html']);
assert.throws(() => buildPagePaths([base, { ...base, id: 'ambiguous' }], config), /path collision/);
assert.equal(formatPcdIdentity(base).identity, 'Audi 80 B5 (1991–1995)');
assert.equal(formatPcdIdentity({ ...base, generation: '' }).identity, 'Audi 80 (1991–1995)');
assert.equal(formatPcdIdentity({ ...base, generation: 'Audi 80' }).identity, 'Audi 80 (1991–1995)');
assert.equal(formatPcdIdentity({ ...base, generation: '1991–1995' }).identity, 'Audi 80 1991–1995');
assert.equal(formatPcdIdentity({ ...base, generation: '1991 .. 1995' }).identity, 'Audi 80 1991–1995');
assert.equal(formatPcdIdentity({ ...base, generation: '1991–1995', years: [{ from: 1995, to: 1995 }] }).identity,
  'Audi 80 1995 (1991–1995 generation)');
assert.equal(formatPcdIdentity({ ...base, generation: '2022–present', years: [{ from: 2026, to: 2026 }] }).identity,
  'Audi 80 2026 (2022–present generation)');
assert.throws(() => formatPcdIdentity({ ...base, generation: '1995' }), /Unsupported PCD generation year label for fixture/);
console.log('PASS Collision suffixes preserve separators and titles distinguish years and generation without guessing');

const all = htmlFiles(root);
const content = all.filter((file) => {
  const html = read(file);
  return !isUtilityPage(html) && !isRedirectPage(html);
});
const stubs = all.filter((file) => file.startsWith('pcd/') && isRedirectPage(read(file))).sort();
assert.deepEqual(stubs, migrations.map(({ from }) => from));
assert.ok(stubs.length >= 52);
const stubPaths = new Set(stubs);
const targets = new Set(content);
const maps = ['sitemap.xml', ...sitemapChildren].map(read);
const sitemapUrls = maps.slice(1).flatMap((xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url));
const indexed = new Set(sitemapUrls);
const expectedUrls = content.map(file => publicOrigin + '/' + (file === 'index.html' ? '' : file));
assert.deepEqual(sitemapUrls.sort(), expectedUrls.sort(), 'Sitemap URLs must match every indexable HTML page');
const byId = new Map(JSON.parse(read('data/pcd/source/vehicles.json')).records.map((record) => [record.id, record]));
for (const { from, to, recordId } of migrations) {
  const html = read(from);
  const canonical = `${publicOrigin}/${to}`;
  assert.ok(targets.has(to) && indexed.has(canonical), to);
  assert.ok(maps.every((xml) => !xml.includes(`${publicOrigin}/${from}`)), from);
  assert.ok(!isUtilityPage(html), from);
  assert.doesNotMatch(html, /<script\b|site-header|hreflang=/i);
  assert.ok(html.includes(`<body data-redirect-to="${to}">`), from);
  assert.equal(readHead(html).canonical, canonical);
  assert.deepEqual(crawlableLinks(html, from).map(({ target }) => target), [to], from);
  const refresh = html.match(/<meta http-equiv="refresh" content="0; url=([^"]+)">/);
  assert.equal(new URL(refresh[1], `${publicOrigin}/${from}`).href, canonical);

  const destination = read(to);
  const record = byId.get(recordId);
  const { identity } = formatPcdIdentity(record);
  const { meta, title, ld } = readHead(destination);
  const heading = `${identity} wheel fitment`;
  assert.equal(decodeHtml(destination.match(/<h1>([^<]+)<\/h1>/)[1]), heading, to);
  assert.equal(title, `${identity} ${record.boltPattern.holes}x${record.boltPattern.diameterMm} PCD | D3 Orient`, to);
  assert.equal(readHead(destination).canonical, canonical);
  assert.deepEqual(meta.get('og:title'), [title], to);
  assert.deepEqual(meta.get('og:url'), [canonical], to);
  const finalCrumb = JSON.parse(ld[0][1])['@graph'][0].itemListElement.at(-1);
  assert.equal(finalCrumb.item, canonical, to);
  assert.equal(finalCrumb.name, heading, to);
}
for (const file of content) {
  for (const { target } of crawlableLinks(read(file), file)) assert.ok(!stubPaths.has(target), `${file} links to ${target}`);
}
const audi = read(manifest.find(({ recordId }) => recordId === 'pcd-b6-audi-80-1991-1995-1995-4x108').path);
assert.match(audi, /<h1>Audi 80 1995 \(1991–1995 generation\) wheel fitment<\/h1>/);
assert.match(audi, /<th scope="row">Application years<\/th><td>1995<\/td>/);
assert.match(audi, /<th scope="row">Generation<\/th><td>1991–1995<\/td>/);
console.log(`PASS ${stubs.length} stubs are excluded from ${indexed.size} sitemap URLs and receive no internal links; all migrated heads agree`);

const first = migrations[0];
const old = { path: first.to, recordId: first.recordId, origin: 'generated' };
const newer = { ...old, path: 'pcd/audi/example-next.html' };
assert.deepEqual(planSlugMigrations([old], [newer], [first]).migrations, [
  { ...first, to: newer.path }, { ...first, from: first.to, to: newer.path }
]);
assert.throws(() => planSlugMigrations([old], [], [first]), /Invalid permanent PCD migration/);
for (const invalid of [
  [{ ...first, to: first.from }],
  [first, { ...first, from: first.to, to: first.from }],
  [first, { ...first, from: first.to, to: newer.path }],
  [first, first],
  [{ ...first, to: newer.path }]
]) assert.throws(() => validateSlugMigrations({ schemaVersion: 1, migrations: invalid }, manifest), /Invalid permanent PCD migration/);

const parent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(parent, 'autohub-pcd-stubs-'));
const script = 'scripts/pcd/generate-redirect-stubs.mjs';
const dependencies = [
  script, 'scripts/pcd/slug-migrations.mjs', 'scripts/pcd/page-names.mjs', 'scripts/pcd/page-selection.mjs',
  'scripts/pcd/pcd-page-template.mjs', 'scripts/site-sitemaps.mjs', 'scripts/site/seo-head.mjs',
  'assets/js/pcd-security.js', 'assets/js/tire-size-links.js', 'scripts/pcd/url-registry.mjs', registryPath, migrationsPath, manifestPath,
  ...new Set(migrations.map(({ to }) => to))
];
const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: temp, encoding: 'utf8' });
try {
  for (const file of dependencies) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  const legacy = path.join(temp, first.from);
  fs.copyFileSync(path.join(root, first.to), legacy);
  for (let count = 0; count < 2; count += 1) {
    run();
    for (const file of stubs) assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
  }
  assert.ok(run('--check').includes(`${migrations.length} permanent redirects`));
  fs.appendFileSync(legacy, '\n');
  const drift = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(drift.status, 1, drift.stderr);
  assert.match(drift.stderr, /stubs are stale/);
  const currentTarget = path.join(temp, first.to);
  const targetBytes = fs.readFileSync(currentTarget);
  fs.unlinkSync(currentTarget);
  const missing = spawnSync(process.execPath, [script], { cwd: temp, encoding: 'utf8' });
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stderr, /Missing or invalid PCD redirect destination/);
  fs.writeFileSync(currentTarget, targetBytes);
  fs.writeFileSync(legacy, '<!doctype html><title>Handwritten page</title>');
  const conflict = spawnSync(process.execPath, [script], { cwd: temp, encoding: 'utf8' });
  assert.equal(conflict.status, 1, conflict.stderr);
  assert.match(conflict.stderr, /Refusing to overwrite unrelated content/);
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), parent);
  assert.match(path.basename(cleanup), /^autohub-pcd-stubs-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS Redirect writer preserves unrelated files, flattens future moves and checks byte-identical output');
