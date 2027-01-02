import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPageConfig, selectRegisteredPages } from './page-selection.mjs';
import { loadPcdSource, root, validatePcdData } from './validate-pcd-data.mjs';
import { generatedMarker, renderPcdPage } from './pcd-page-template.mjs';
import { pcdRelatedBlock } from '../site/link-graph.mjs';
import { isOwnedPcdStub, migrationsPath, planSlugMigrations, validateSlugMigrations } from './slug-migrations.mjs';
import { readPcdUrlRegistry, registryPath, validatePcdUrlRegistry } from './url-registry.mjs';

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
  const records = new Map(source.records.map((record) => [record.id, record]));
  const manualIds = new Set();
  const manual = config.manualPages.map((file) => {
    if (!fs.lstatSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Missing or invalid manual PCD page: ${file}.`);
    }
    const html = read(file);
    const recordIds = [...html.matchAll(/data-pcd-record="([^"]+)"/g)].map((match) => match[1]);
    for (const id of recordIds) {
      if (!records.has(id)) throw new Error(`Manual PCD page ${file} references missing record ${id}.`);
      manualIds.add(id);
    }
    if (isUtilityPage(html) || isRedirectPage(html) || html.includes(generatedMarker)) {
      throw new Error(`Invalid manual PCD page: ${file}.`);
    }
    const catalogOnly = config.catalogOnlyPages?.includes(file);
    return { path: file, origin: 'manual', recordId: recordIds[0] ?? null, ...(catalogOnly ? { catalogOnly } : {}) };
  });
  const history = validateSlugMigrations(JSON.parse(read(migrationsPath)));
  const registered = validatePcdUrlRegistry(readPcdUrlRegistry(), config.manualPages, history);
  const { selected, registry, eligible, manualSkipped, capped } = selectRegisteredPages(source.records, config, registered, manualIds);
  validatePcdData(source);
  const generated = selected.map(({ path, record }) => ({
    path, origin: 'generated', recordId: record.id, verificationStatus: record.verificationStatus
  }));
  const entries = [...manual, ...generated]
    .sort((left, right) => left.path < right.path ? -1 : Number(left.path > right.path));
  const manifestByPath = new Map(entries.map((entry) => [entry.path, entry]));
  const siteFiles = htmlFiles(root);
  const previous = fs.existsSync(path.join(root, manifestPath)) ? JSON.parse(read(manifestPath)) : { pages: [] };
  const previousEntries = Array.isArray(previous) ? previous : previous.pages;
  for (const { path: file, recordId, origin, mode } of previousEntries) {
    if ((origin ?? mode) === 'generated') {
      if (!registered.pages.has(recordId)) throw new Error(`Published PCD URL ${file} (${recordId}) is missing from the URL registry.`);
    } else if (manifestByPath.get(file)?.origin !== 'manual' || manifestByPath.get(file).recordId !== recordId) {
      throw new Error(`Published manual PCD URL ${file} (${recordId}) must remain reserved.`);
    }
  }
  const ledger = planSlugMigrations(previousEntries, entries, history);
  const redirects = new Map(ledger.migrations.map((move) => [move.from, move.recordId]));
  const owners = new Map([...generated.map(({ path, recordId }) => [path, recordId]), ...redirects]);
  const pcdFiles = new Set([...siteFiles.filter((file) => file.startsWith('pcd/')), ...manifestByPath.keys(), ...redirects.keys()]);
  for (const file of pcdFiles) {
    if (manifestByPath.get(file)?.origin === 'manual') continue;
    const stat = fs.lstatSync(path.join(root, file), { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile()) throw new Error(`PCD URL is occupied by a non-regular file: ${file}.`);
    const recordId = owners.get(file);
    if (!recordId) throw new Error(`PCD URL is outside the registry and migration ledger: ${file}.`);
    const html = read(file).replaceAll('\r\n', '\n');
    const ownedPage = html.startsWith(`<!doctype html>\n${generatedMarker}\n`)
      && html.includes(`<main data-pcd-record="${recordId}">`);
    if (!ownedPage && !(redirects.has(file) && isOwnedPcdStub(html, recordId, owners))) {
      throw new Error(`Refusing to overwrite unrelated content at PCD URL ${file} (${recordId}).`);
    }
  }

  // Persist reservations and migration history before publishing pages or replacing the manifest.
  const outputs = new Map([[registryPath, JSON.stringify(registry, null, 2) + '\n'], [migrationsPath, JSON.stringify(ledger, null, 2) + '\n']]);
  const shell = templateShell();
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
  const collisions = selected.filter((entry) => entry.collisionResolved).length;
  const summary = `${selected.length} selected from ${eligible} eligible; ${policySkipped} skipped by policy, ${manualSkipped} reserved for manual paths, ${capped} beyond the cap, ${collisions} paths disambiguated.`;
  return { outputs, summary };
}

function main() {
  const { outputs, summary } = buildOutputs(loadPcdSource(), loadPageConfig());
  const stale = [...outputs].filter(([file, content]) => {
    const target = path.join(root, file);
    return !fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(content));
  });
  if (process.argv.includes('--check')) {
    if (stale.length) throw new Error(`PCD pages are stale. Run npm run pcd:pages:generate.\n${stale.map(([file]) => file).join('\n')}`);
    console.log(`Generated PCD pages are up to date: ${summary}`);
    return;
  }
  for (const [file, content] of stale) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  console.log(`Generated PCD pages, manifest and sitemaps: ${summary}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
