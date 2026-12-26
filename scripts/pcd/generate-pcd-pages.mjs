import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPagePaths, isPublishable, loadPageConfig, selectPublishableRecords } from './page-selection.mjs';
import { loadPcdSource, root, validatePcdData } from './validate-pcd-data.mjs';
import { generatedMarker, renderPcdPage } from './pcd-page-template.mjs';
import { pcdRelatedBlock } from '../site/link-graph.mjs';
import { migrationsPath, planSlugMigrations, validateSlugMigrations } from './slug-migrations.mjs';

import { htmlFiles, isRedirectPage, isUtilityPage, sitemapOutputs } from '../site-sitemaps.mjs';
export { isRedirectPage, isUtilityPage } from '../site-sitemaps.mjs';
const manifestPath = 'data/pcd/pages-manifest.json';
const templatePath = 'pcd/bmw/e46.html';
function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function templateShell() {
  const template = read(templatePath);
  const header = template.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0];
  const footer = template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
  if (!header || !footer) throw new Error(`The shared PCD header or footer is missing from ${templatePath}.`);
  return { header, footer };
}

function buildOutputs(source, config) {
  validatePcdData(source);
  const records = new Map(source.records.map((record) => [record.id, record]));
  const manual = config.manualPages.map((path) => {
    const html = read(path);
    const recordIds = [...html.matchAll(/data-pcd-record="([^"]+)"/g)].map((match) => match[1]);
    for (const id of recordIds) {
      if (!records.has(id)) throw new Error(`Manual PCD page ${path} references missing record ${id}.`);
    }
    if (isUtilityPage(html) || isRedirectPage(html)) throw new Error(`Manual PCD page ${path} is not indexable content.`);
    const catalogOnly = config.catalogOnlyPages?.includes(path);
    return { path, origin: 'manual', recordId: recordIds[0] ?? null, ...(catalogOnly ? { catalogOnly } : {}) };
  });
  const eligible = source.records.filter(isPublishable).length;
  const candidates = selectPublishableRecords(source.records, config, { limit: source.records.length });
  const selected = buildPagePaths(candidates.slice(0, config.maxPages), config);
  const shell = templateShell();
  const generated = selected.map(({ path, record }) => ({
    path, origin: 'generated', recordId: record.id, verificationStatus: record.verificationStatus
  }));
  const entries = [...manual, ...generated]
    .sort((left, right) => left.path < right.path ? -1 : Number(left.path > right.path));
  const manifestByPath = new Map(entries.map((entry) => [entry.path, entry]));
  const siteFiles = htmlFiles(root);
  const previous = fs.existsSync(path.join(root, manifestPath)) ? JSON.parse(read(manifestPath)) : { pages: [] };
  const previousEntries = Array.isArray(previous) ? previous : previous.pages;
  const history = fs.existsSync(path.join(root, migrationsPath))
    ? validateSlugMigrations(JSON.parse(read(migrationsPath))) : [];
  const ledger = planSlugMigrations(previousEntries, entries, history);
  const redirects = new Map(ledger.migrations.map((move) => [move.from, move.recordId]));
  const previouslyGenerated = new Set(previousEntries.filter((entry) => (entry.origin ?? entry.mode) === 'generated').map((entry) => entry.path));
  const obsolete = [];
  for (const file of siteFiles.filter((file) => file.startsWith('pcd/'))) {
    const entry = manifestByPath.get(file);
    if (entry?.origin === 'manual') continue;
    const html = read(file);
    const marked = html.startsWith(`<!doctype html>\n${generatedMarker}\n`);
    if (redirects.has(file)) {
      // The stub generator owns this path. Keep the old page in place until the stub is ready.
      if (!isRedirectPage(html) && !(marked && html.includes(`data-pcd-record="${redirects.get(file)}"`))) {
        throw new Error(`Refusing to reserve unrelated content for a PCD redirect: ${file}.`);
      }
      continue;
    }
    if (!entry) {
      if (!previouslyGenerated.has(file) || !marked) throw new Error(`Orphan PCD page: ${file}.`);
      obsolete.push(file);
    } else if (!marked) {
      throw new Error(`Refusing to overwrite an unmarked PCD page: ${file}.`);
    }
  }

  // Persist the migration ledger before the page manifest so an interrupted run can still recover old paths.
  const outputs = new Map([[migrationsPath, JSON.stringify(ledger, null, 2) + '\n']]);
  for (const { path: pagePath, record } of selected) {
    const { holes, diameterMm } = record.boltPattern;
    const hasBoltPage = fs.existsSync(path.join(root, `pcd/bolt-pattern/${holes}x${diameterMm}.html`));
    // This generator owns related blocks in generated PCD pages.
    const relatedBlock = pcdRelatedBlock(record, entries, records, { source: pagePath, hasBoltPage });
    outputs.set(pagePath, renderPcdPage(record, { pagePath, shell, relatedBlock }));
  }
  const enginePages = JSON.parse(read('data/engines/pages-manifest.json')).pages;
  const i18nPages = JSON.parse(read('data/i18n/pages-manifest.json')).pages;
  outputs.set(manifestPath, JSON.stringify({ schemaVersion: 1, batch: config.batch, pages: entries }, null, 2) + '\n');
  for (const [file, content] of sitemapOutputs(root, siteFiles, { pcdPages: entries, enginePages, i18nPages })) {
    if (['sitemap-core.xml', 'sitemap-pcd.xml', 'sitemap.xml'].includes(file)) outputs.set(file, content);
  }
  const policySkipped = source.records.length - eligible;
  const manualSkipped = eligible - candidates.length;
  const capped = candidates.length - selected.length;
  const collisions = selected.filter((entry) => entry.collisionResolved).length;
  const summary = `${selected.length} selected from ${eligible} eligible; ${policySkipped} skipped by policy, ${manualSkipped} reserved for manual paths, ${capped} beyond the cap, ${collisions} paths disambiguated.`;
  return { outputs, obsolete, summary };
}

function main() {
  const { outputs, obsolete, summary } = buildOutputs(loadPcdSource(), loadPageConfig());
  if (process.argv.includes('--check')) {
    const stale = [...outputs].filter(([file, content]) => {
      const target = path.join(root, file);
      return !fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(content));
    }).map(([file]) => file).concat(obsolete);
    if (stale.length) throw new Error(`PCD pages are stale. Run npm run pcd:pages:generate.\n${stale.join('\n')}`);
    console.log(`Generated PCD pages are up to date: ${summary}`);
    return;
  }
  for (const [file, content] of outputs) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  for (const file of obsolete) fs.unlinkSync(path.join(root, file));
  console.log(`Generated PCD pages, manifest and sitemaps: ${summary}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
