import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { enginePageMaker } from '../../scripts/engines/engine-page-selection.mjs';
import { readSourceData, REGIONS } from '../../scripts/engines/lib.mjs';
import { htmlFiles, isRedirectPage, isUtilityPage } from '../../scripts/site-sitemaps.mjs';
import {
  crawlableLinks, homepageBrowsePages, managedBlock, patternCategory, patternKey, pcdCategoryBlock, pcdIndex, renderIndexBlock
} from '../../scripts/site/link-graph.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pcdManifest = 'data/pcd/pages-manifest.json';
const engineManifest = 'data/engines/pages-manifest.json';
const pcdConfig = 'data/pcd/pages.config.json';
const engineConfig = 'data/engines/pages.config.json';
const vehicles = 'data/pcd/source/vehicles.json';
const pcd = JSON.parse(read(pcdManifest)).pages;
const engines = JSON.parse(read(engineManifest)).pages;
const pcdById = new Map(JSON.parse(read(vehicles)).records.map((record) => [record.id, record]));
const engineById = new Map(readSourceData().records.map((record) => [record.id, record]));
const generated = [...pcd, ...engines].filter(({ origin }) => origin === 'generated');
const published = new Map(htmlFiles(root).map((file) => [file, read(file)])
  .filter(([, html]) => !isUtilityPage(html) && !isRedirectPage(html)));
const sortedPaths = (pages) => pages.map(({ path }) => path).sort();

const browseInputs = {
  pcdRecords: pcdById, engineRecords: engineById,
  pcdMakerPriority: JSON.parse(read(pcdConfig)).makerPriority,
  engineMakerPriority: JSON.parse(read(engineConfig)).makerPriority
};
const browse = homepageBrowsePages(pcd, engines, browseInputs);
assert.deepEqual(homepageBrowsePages([...pcd].reverse(), [...engines].reverse(), browseInputs), browse);
function expectedGenerated(manifest, priority, maker, limit) {
  const generatedPages = manifest.filter(({ origin }) => origin === 'generated')
    .sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path));
  const ranked = priority.flatMap((slug) => generatedPages.filter((entry) => maker(entry) === slug));
  const unranked = generatedPages.filter((entry) => !priority.includes(maker(entry)));
  return [...ranked, ...unranked].slice(0, limit).map(({ path }) => path);
}
const expectedPaths = [
  ...sortedPaths(pcd.filter(({ origin, catalogOnly }) => origin === 'manual' && !catalogOnly)),
  'engines/volvo-b5202.html',
  ...expectedGenerated(pcd, browseInputs.pcdMakerPriority, ({ recordId }) => pcdById.get(recordId).makerSlug, 8),
  ...expectedGenerated(engines, browseInputs.engineMakerPriority, ({ recordId }) => enginePageMaker(engineById.get(recordId)).slug, 4)
];
const browseBlock = managedBlock(read('index.html'), 'browse', 'index.html');
assert.equal(expectedPaths.length, 19);
assert.deepEqual(browse.map(({ path }) => path), expectedPaths);
assert.deepEqual(crawlableLinks(browseBlock, 'index.html'), expectedPaths.map((target) => ({
  target, fragment: '', noLang: target !== 'engines/volvo-b5202.html'
})));
assert.deepEqual([...browseBlock.matchAll(/<a href="\/([^"]+)"[^>]*>[^<]+<\/a>/g)].map(([, href]) => href), expectedPaths);
console.log('PASS Homepage browse selection is deterministic and follows manifests, maker priority and language modes');

const linksFrom = new Map([...published].map(([file, html]) => [
  file, new Set(crawlableLinks(html, file).map(({ target }) => target))
]));
const degrees = generated.map(({ path }) => {
  const degree = [...linksFrom].filter(([source, links]) => source !== path && links.has(path)).length;
  assert.ok(degree > 0, `No inbound links to ${path}`);
  return degree;
}).sort((a, b) => a - b);
const median = (degrees[Math.floor((degrees.length - 1) / 2)] + degrees[Math.floor(degrees.length / 2)]) / 2;
console.log(`PASS ${generated.length} generated pages have crawlable inbound links (min/median/max ${degrees[0]}/${median}/${degrees.at(-1)})`);

function assertIndex(file, manifest, makerAnchor) {
  const entries = new Map(manifest.map((entry) => [entry.path, entry]));
  const block = managedBlock(read(file), 'index', file);
  const allLinks = crawlableLinks(block, file);
  assert.deepEqual(allLinks.map(({ target }) => target).sort(), sortedPaths(manifest));
  assert.ok(allLinks.every(({ noLang }) => noLang), file);
  const seen = new Set();
  for (const [, id, count, group] of block.matchAll(/<details class="link-index-group" id="([^"]+)">\s*<summary>[\s\S]*?<span class="count">(\d+)<\/span><\/summary>([\s\S]*?)<\/details>/g)) {
    assert.ok(!seen.has(id), id);
    seen.add(id);
    const links = crawlableLinks(group, file);
    assert.ok(links.length > 0, id);
    assert.equal(links.length, Number(count), id);
    for (const { target } of links) assert.equal(id, makerAnchor(entries.get(target)), target);
  }
  assert.equal((block.match(/<details\b/g) ?? []).length, seen.size);
  assert.equal(seen.size, new Set(manifest.map(makerAnchor)).size);
}
assertIndex('pcd.html', pcd, ({ recordId }) => `make-${recordId ? pcdById.get(recordId).makerSlug : 'bolt-pattern'}`);
assertIndex('engines.html', engines, ({ recordId }) => `engine-${enginePageMaker(engineById.get(recordId)).slug}`);
console.log('PASS Both hub indexes cover their manifests with unique anchors and exact maker counts');

const linkSection = (block, heading) =>
  [...block.matchAll(/<h2>([^<]+)<\/h2>\s*(<ul>[\s\S]*?<\/ul>)/g)].find(([, title]) => title === heading)?.[2] ?? '';

for (const [manifest, records, isPcd] of [[pcd, pcdById, true], [engines, engineById, false]]) {
  const byPath = new Map(manifest.map((entry) => [entry.path, entry]));
  const hub = isPcd ? 'pcd.html' : 'engines.html';
  for (const { path: file, recordId } of manifest) {
    const block = managedBlock(read(file), 'related', file);
    assert.notEqual(block, null, file);
    const links = crawlableLinks(block, file);
    const targets = links.map(({ target }) => target);
    assert.equal(new Set(targets).size, targets.length, file);
    assert.ok(targets.every((target) => target !== file && (target === hub || byPath.has(target))), file);
    const pattern = patternCategory(file);
    if (pattern) {
      const expected = manifest.filter((entry) => entry.origin === 'generated' && patternKey(records.get(entry.recordId).boltPattern) === pattern);
      assert.equal(targets.length, Math.min(60, expected.length) + Number(expected.length > 60), file);
      assert.ok(targets.every((target) => target === hub || expected.some((page) => page.path === target)), file);
      continue;
    }

    assert.ok(targets.length <= 16, file);
    const record = records.get(recordId);
    if (isPcd) {
      const generations = crawlableLinks(linkSection(block, 'Other generations of this model'), file);
      assert.ok(generations.length <= 8, file);
      for (const { target } of generations) {
        const sibling = records.get(byPath.get(target).recordId);
        assert.equal(sibling.makerSlug, record.makerSlug, target);
        assert.equal(sibling.modelSlug, record.modelSlug, target);
        assert.notEqual(sibling.generation, record.generation, target);
      }
      const pattern = patternKey(record.boltPattern);
      const samePattern = crawlableLinks(linkSection(block, 'Same bolt pattern'), file);
      const category = `pcd/bolt-pattern/${pattern}.html`;
      assert.equal(samePattern.some(({ target }) => target === category), published.has(category), file);
      assert.ok(samePattern.filter(({ target }) => target !== category).length <= 6, file);
      for (const { target } of samePattern) {
        if (target !== category) assert.equal(patternKey(records.get(byPath.get(target).recordId).boltPattern), pattern, target);
      }
      assert.deepEqual(links.filter(({ target }) => target === hub).map(({ fragment }) => fragment), [`make-${record.makerSlug}`], file);
    } else {
      const maker = enginePageMaker(record).slug;
      const siblings = links.filter(({ target }) => target !== hub);
      assert.ok(siblings.length <= 8, file);
      for (const { target } of siblings) assert.equal(enginePageMaker(records.get(byPath.get(target).recordId)).slug, maker, target);
      assert.deepEqual(links.filter(({ target }) => target === hub).map(({ fragment }) => fragment), [`engine-${maker}`], file);
    }
  }
}
console.log('PASS Related links stay in domain, use exact recorded grouping keys, and respect caps');

const fixture = { id: 'fixture', maker: '<script>Fixture</script>', makerSlug: 'fixture', model: 'A "quoted" model',
  modelSlug: 'model', generation: 'I', boltPattern: { holes: 5, diameterMm: 108 } };
const entry = { path: 'pcd/fixture/model.html', origin: 'generated', recordId: fixture.id };
const escaped = renderIndexBlock(pcdIndex([entry], [fixture]), { source: 'pcd.html', title: 'Fitment' });
assert.ok(!escaped.includes('<script>') && !escaped.includes('"quoted"'));
assert.match(escaped, /&lt;script&gt;Fixture&lt;\/script&gt; A &quot;quoted&quot; model I/);
const large = Array.from({ length: 64 }, (_, number) => ({
  ...entry, path: `pcd/fixture/model-${number}.html`, recordId: `fixture-${number}`
}));
const category = 'pcd/bolt-pattern/5x108.html';
const capped = pcdCategoryBlock('5x108', large, large.map(({ recordId }) => ({ ...fixture, id: recordId })), category);
assert.equal(crawlableLinks(capped, category).length, 61);
assert.deepEqual(crawlableLinks(capped, category).at(-1), { target: 'pcd.html', fragment: 'linkIndexTitle', noLang: false });
console.log('PASS Escaping and the 60-result category cap hold on fixtures');

const tempParent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(tempParent, 'autohub-site-links-'));
const script = 'scripts/site/generate-link-blocks.mjs';
const outputs = ['index.html', 'pcd.html', 'engines.html', ...[...pcd, ...engines].filter(({ origin }) => origin === 'manual').map(({ path }) => path)];
const inputs = [
  ...outputs, ...generated.map(({ path }) => path), script, 'scripts/site/link-graph.mjs',
  'scripts/engines/lib.mjs', 'scripts/engines/engine-page-selection.mjs',
  'scripts/pcd/page-names.mjs', 'scripts/i18n/render-language-page.mjs', 'scripts/i18n/localization-runtime.mjs',
  'scripts/site-sitemaps.mjs', 'scripts/site/seo-head.mjs', pcdConfig, engineConfig,
  'assets/js/engine-search-core.js', 'assets/js/pcd-security.js', pcdManifest, engineManifest, vehicles,
  ...REGIONS.map((region) => `data/engines/source/regions/${region}.json`)
];
const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: temp, encoding: 'utf8' });
try {
  for (const file of inputs) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  const target = path.join(temp, 'pcd.html');
  fs.writeFileSync(target, read('pcd.html').replace('id="linkIndexTitle"', 'id="staleTitle"'));
  fs.writeFileSync(path.join(temp, 'index.html'), read('index.html').replace('id="browseTitle"', 'id="staleBrowseTitle"'));
  const stale = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(stale.status, 1, stale.stderr);
  assert.match(stale.stderr, /Managed link blocks are stale[\s\S]+index\.html/);
  assert.match(stale.stderr, /Managed link blocks are stale[\s\S]+pcd\.html/);
  for (let count = 0; count < 2; count += 1) {
    run();
    for (const file of outputs) {
      assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
    }
  }
  assert.match(run('--check'), /up to date/);
  fs.appendFileSync(target, '\n<!-- links:index:start -->');
  const duplicate = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(duplicate.status, 1, duplicate.stderr);
  assert.match(duplicate.stderr, /invalid index link markers/);
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), tempParent);
  assert.match(path.basename(cleanup), /^autohub-site-links-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS Managed link regeneration is byte-identical and detects drift and duplicate markers');
