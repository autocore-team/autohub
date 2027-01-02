import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../../scripts/dtc/validate.mjs';
import { readReferenceDefinitions } from '../../scripts/dtc/generate-reference-pages.mjs';
import { publicOrigin } from '../../scripts/site-sitemaps.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = 'scripts/dtc/generate-reference-pages.mjs';
const sitemap = 'sitemap-core.xml';
const diagnostics = 'diagnostics.html';
const editorialDirectory = 'data/dtc/reference-pages/';
const coreUrls = [...fs.readFileSync(path.join(root, sitemap), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(([, url]) => url);
const coreFiles = coreUrls.map(url => url === publicOrigin + '/' ? 'index.html' : url.slice(publicOrigin.length + 1));
const baselineArticles = coreFiles.filter(file => file.startsWith('dtc/'));
const fixtureFiles = [
  ...coreFiles, sitemap, 'scripts/dtc', 'data/dtc', 'scripts/site-sitemaps.mjs', 'scripts/site/link-graph.mjs', 'scripts/site/seo-head.mjs',
  'scripts/engines/engine-page-selection.mjs', 'scripts/engines/lib.mjs', 'scripts/pcd/page-names.mjs',
  'assets/js/engine-search-core.js', 'assets/js/pcd-security.js', 'assets/images/diagnostics', 'assets/diagrams',
  ...['pcd', 'engines', 'i18n'].map(directory => `data/${directory}/pages-manifest.json`)
];

test('one publication command keeps reviewed articles, Diagnostics and the core sitemap in sync', () => {
  const publishedIds = new Set(readReferenceDefinitions().map(({ recordId }) => recordId));
  const catalog = loadCatalog();
  const sources = new Map(catalog.sources.map(source => [source.id, source]));
  const fixture = catalog.records.filter(record => record.code === 'P0430').concat(catalog.records)
    .find(record => record.namespace === 'obd2' && record.publication === 'eligible' && !publishedIds.has(record.id)
      && record.definition.evidence.length === 1 && record.definition.evidence.every(ref => {
        const [sourceId, locatorId] = ref.split('#');
        const source = sources.get(sourceId);
        return source && !source.supersededBy && source.locators.some(locator => locator.id === locatorId && locator.pdfPage);
      }));
  assert.ok(fixture, 'Expected an eligible code with PDF evidence and no article');
  const { code, id: recordId } = fixture;
  const [documentId, locatorId] = fixture.definition.evidence[0].split('#');
  const citation = sources.get(documentId).locators.find(({ id }) => id === locatorId);
  const definition = {
    recordId, heading: 'Publication test reference', description: 'Test fixture for the DTC publication pipeline.',
    reviewedOn: '2027-01-02', sources: [{ id: 'definition', catalogId: documentId, scope: 'Test fixture' }],
    sections: [{ id: 'fixture', heading: 'Test evidence', format: 'paragraphs', claims: [
      { text: 'This section is generated only in the isolated publication test.',
        evidence: [{ source: 'definition', page: citation.pdfPage, section: citation.section }] }
    ] }], additionalRelatedRecordIds: ['obd2-p0420']
  };
  const article = `dtc/${code.toLowerCase()}.html`;
  const sourceFile = `${editorialDirectory}${code.toLowerCase()}.json`;
  const parent = fs.realpathSync(os.tmpdir());
  const temp = fs.mkdtempSync(path.join(parent, 'autohub-dtc-publication-'));
  const local = file => path.join(temp, file);
  const read = file => fs.readFileSync(local(file), 'utf8');
  const write = (file, text) => fs.writeFileSync(local(file), text);
  const writeDefinition = value => write(sourceFile, JSON.stringify(value));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: temp, encoding: 'utf8' });
  const snapshot = () => [diagnostics, sitemap, ...baselineArticles, article].map(file => fs.existsSync(local(file))
    ? [read(file), fs.statSync(local(file)).mtimeMs] : null);
  const rejectsWithoutWriting = (message, ...args) => {
    const before = snapshot();
    const result = run(...args);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, message);
    assert.deepEqual(snapshot(), before);
  };
  const ok = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
  };
  try {
    for (const file of fixtureFiles) fs.cpSync(path.join(root, file), local(file), { recursive: true });
    ok('--check');

    writeDefinition({ ...definition, recordId: 'obd2-b0000' });
    rejectsWithoutWriting(/expected an unambiguous published record/);
    writeDefinition({ ...definition, sources: [] });
    rejectsWithoutWriting(/expected at least 1 items/);
    writeDefinition({ ...definition, sources: [{ ...definition.sources[0], catalogId: 'unknown-catalog-source' }] });
    rejectsWithoutWriting(/invalid source metadata/);
    writeDefinition(JSON.parse(read(editorialDirectory + 'p0420.json')));
    rejectsWithoutWriting(/Duplicate DTC reference page dtc\/p0420\.html/);

    writeDefinition(definition);
    rejectsWithoutWriting(/DTC publication outputs are stale[\s\S]*sitemap-core\.xml/, '--check');
    assert.ok(!fs.existsSync(local(article)));
    ok();
    assert.ok(read(article).includes(`<link rel="canonical" href="${publicOrigin}/${article}">`));
    assert.ok(read(article).includes('href="../dtc/p0420.html"'));
    assert.ok(read(diagnostics).includes(`href="${article}" data-dtc-reference="${code}" data-no-lang`));
    const newSitemap = read(sitemap);
    const newUrls = [...newSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
    assert.deepEqual(newUrls, [...coreUrls, `${publicOrigin}/${article}`].sort());
    const generated = snapshot();
    ok();
    ok('--check');
    assert.deepEqual(snapshot(), generated);

    write(sitemap, newSitemap.replace(`  <url><loc>${publicOrigin}/${article}</loc></url>\n`, ''));
    rejectsWithoutWriting(/sitemap-core\.xml/, '--check');
    ok();
    assert.equal(read(sitemap), newSitemap);

    fs.unlinkSync(local(sourceFile));
    rejectsWithoutWriting(/Published DTC URL is missing its editorial record or unmanaged/);
    fs.unlinkSync(local(article));
    rejectsWithoutWriting(/Published DTC URL is missing its editorial record or unmanaged/);
    write(diagnostics, read(diagnostics).split(/(?<=\n)/).filter(line => !line.includes(`data-dtc-reference="${code}"`)).join(''));
    rejectsWithoutWriting(/Published DTC URL is missing its editorial record or unmanaged/);

    write(sitemap, fs.readFileSync(path.join(root, sitemap), 'utf8'));
    write(diagnostics, read(diagnostics) + `\n<a href="${article}">Invalid manual link</a>\n`);
    rejectsWithoutWriting(/diagnostics\.html links to an unpublished DTC article/);
  } finally {
    const cleanup = fs.realpathSync(temp);
    assert.equal(path.dirname(cleanup), parent);
    assert.match(path.basename(cleanup), /^autohub-dtc-publication-/);
    fs.rmSync(cleanup, { recursive: true, force: true });
  }
});
