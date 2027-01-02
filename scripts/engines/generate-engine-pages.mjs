import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ROOT_DIR, readSourceData, readText, stableJson } from './lib.mjs';
import { validateEngineData } from './validate-engine-data.mjs';
import { buildEngineRoutes, loadEnginePageConfig, selectEnginePages } from './engine-page-selection.mjs';
import { generatedMarker, renderEnginePage } from './engine-page-template.mjs';
import { readEngineUrlRegistry, redirectMarker, registryPath, renderEngineRedirect, validateEngineUrlRegistry, volvoPage } from './engine-url-registry.mjs';
import { engineRelatedBlock } from '../site/link-graph.mjs';
import { htmlFiles, isRedirectPage, isUtilityPage, publicOrigin, sitemapOutputs } from '../site-sitemaps.mjs';

const require = createRequire(import.meta.url);
const oilRegistry = require('../../data/engine-oil-links.js');
const publicOil = new Map(require('../../oil-data.js').records.map((record) => [record.id, record]));
const manifestPath = 'data/engines/pages-manifest.json';
const routePath = 'data/engines/engine-pages.js';
const read = (file) => readText(path.join(ROOT_DIR, file));

export function readManualRoutes(html) {
  const literal = html.match(/const enginePagePaths = (\{[\s\S]*?\});/)?.[1];
  if (!literal) throw new Error('Manual engine routes are missing from engines.html.');
  return vm.runInNewContext(`(${literal})`);
}

function readEnglishLabels(html) {
  const literal = html.match(/const translations = (\{[\s\S]*?\});\s*const engineSearchCore/)?.[1];
  if (!literal) throw new Error('Engine translations are missing from engines.html.');
  return vm.runInNewContext(`(${literal})`).en;
}

export function readEngineShell() {
  const template = read(volvoPage.path).replaceAll('\r\n', '\n');
  const header = template.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0]
    ?.replace(/\n *<div class="site-language-switcher"[^>]*>[\s\S]*?<\/div>/, '');
  const footer = template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
  if (!header || !footer || header.includes('data-lang=')) throw new Error('Could not read the shared engine page shell.');
  return { header, footer };
}

function oilLinksFor(record) {
  const ids = new Set([record.oilRecord, ...oilRegistry.filter((link) => link.engineId === record.id).map((link) => link.oilId)]);
  const links = [];
  for (const id of ids) {
    const oil = publicOil.get(id);
    if (!oil || oil.status === 'legacyPending') continue;
    const label = [oil.make, oil.model, oil.engineCode].filter(Boolean).join(' ');
    links.push({ id, label: label || 'Open Oil Guide record' });
  }
  return links;
}

function buildOutputs(source, config, registry) {
  if (!config.manualPages.some(({ path, recordId }) => path === volvoPage.path && recordId === volvoPage.recordId)) {
    throw new Error(`Manual Volvo page must remain reserved for ${volvoPage.recordId} at ${volvoPage.path}.`);
  }
  const registered = validateEngineUrlRegistry(registry, config.manualPages);
  const { redirects } = registered;
  const selection = selectEnginePages(source.records, config, registered);
  const { selected, urlRegistry } = selection;
  const { errors } = validateEngineData(source);
  if (errors.length) throw new Error(`Engine source validation failed:\n${errors.join('\n')}`);
  const enginesHtml = read('engines.html');
  const manualRoutes = readManualRoutes(enginesHtml);
  for (const { path: file, recordId } of config.manualPages) {
    const absolute = path.join(ROOT_DIR, file);
    if (manualRoutes[recordId] !== file || !source.records.some((record) => record.id === recordId)
      || !fs.lstatSync(absolute, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Invalid manual engine page: ${file} (${recordId}).`);
    }
    const html = read(file);
    if (isUtilityPage(html) || isRedirectPage(html) || html.includes(generatedMarker)) {
      throw new Error(`Invalid manual engine page: ${file} (${recordId}).`);
    }
  }
  const { routes, routesByRecordId, ambiguous } = buildEngineRoutes(selected, source.records, manualRoutes);
  const pages = [
    ...config.manualPages.map((entry) => ({ ...entry, origin: 'manual', localized: true })),
    ...selected.map(({ path, record }) => ({
      path, origin: 'generated', recordId: record.id, region: record.regionKey,
      verificationStatus: record.verification.status, localized: false
    }))
  ].sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path));
  const entries = new Map(pages.map((entry) => [entry.path, entry]));
  const previous = fs.existsSync(path.join(ROOT_DIR, manifestPath)) ? JSON.parse(read(manifestPath)).pages : [];
  const registeredPaths = new Map(registry.pages.map(({ recordId, path }) => [path, recordId]));
  for (const { path: file, recordId, origin } of previous) {
    const current = entries.get(file);
    if (origin === 'manual' && current?.origin === origin && current.recordId === recordId) continue;
    if (origin === 'generated' && registeredPaths.get(file) === recordId) continue;
    if (origin === 'generated' && redirects.get(file)?.recordId === recordId) continue;
    throw new Error(`Published engine URL ${file} (${recordId}) is no longer reserved. Restore its registry entry or declare a migration.`);
  }
  const files = htmlFiles(ROOT_DIR);
  const engineFiles = new Set([...files.filter((file) => file.startsWith('engines/')), ...entries.keys(), ...redirects.keys()]);
  for (const file of engineFiles) {
    if (entries.get(file)?.origin === 'manual') continue;
    const stat = fs.lstatSync(path.join(ROOT_DIR, file), { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile()) throw new Error(`Engine URL is occupied by a non-regular file: ${file}.`);
    const recordId = entries.get(file)?.recordId ?? redirects.get(file)?.recordId;
    if (!recordId) throw new Error(`Engine page is outside the URL registry: ${file}. Restore its reservation.`);
    const html = read(file).replaceAll('\r\n', '\n');
    const ownedPage = html.startsWith(`<!doctype html>\n${generatedMarker}\n`)
      && html.includes(`<main data-engine-record="${recordId}">`);
    const ownedRedirect = redirects.has(file) && html.startsWith(`<!doctype html>\n${redirectMarker}\n`)
      && html.includes(` data-engine-record="${recordId}">`);
    if (!ownedPage && !ownedRedirect) {
      throw new Error(`Refusing to overwrite engine URL ${file} with content for ${recordId}.`);
    }
  }

  const shell = readEngineShell();
  const labels = readEnglishLabels(enginesHtml);
  const records = new Map(source.records.map((record) => [record.id, record]));
  // Persist reservations before publishing pages, and write migration targets before redirect sources.
  const outputs = new Map([[registryPath, stableJson(urlRegistry)]]);
  for (const { record, path: pagePath, disambiguated } of selected) {
    // This generator owns related blocks in generated engine pages.
    const relatedBlock = engineRelatedBlock(record, pages, records, { source: pagePath, localized: false });
    outputs.set(pagePath, renderEnginePage(record, { pagePath, shell, labels, oilLinks: oilLinksFor(record), disambiguated, relatedBlock }));
  }
  for (const [file, redirect] of redirects) {
    const target = outputs.get(redirect.to);
    if (!target || isUtilityPage(target) || isRedirectPage(target)
      || !target.includes(`<main data-engine-record="${redirect.recordId}">`)
      || !target.includes(`<link rel="canonical" href="${publicOrigin}/${redirect.to}">`)) {
      throw new Error(`Invalid engine redirect target ${redirect.to} for ${file} (${redirect.recordId}).`);
    }
    outputs.set(file, renderEngineRedirect(redirect));
  }
  outputs.set(manifestPath, stableJson({ schemaVersion: 1, batch: config.batch, pages }));
  outputs.set(routePath, [
    '// Generated by scripts/engines/generate-engine-pages.mjs. Do not edit manually.',
    `window.AUTOHUB_ENGINE_PAGES = ${JSON.stringify(routes, null, 2)};`,
    `window.AUTOHUB_ENGINE_PAGES_BY_RECORD_ID = ${JSON.stringify(routesByRecordId, null, 2)};`,
    ''
  ].join('\n'));
  for (const [file, content] of sitemapOutputs(ROOT_DIR, files, {
    pcdPages: JSON.parse(read('data/pcd/pages-manifest.json')).pages, enginePages: pages,
    i18nPages: JSON.parse(read('data/i18n/pages-manifest.json')).pages
  })) {
    // The language-page generator owns sitemap-i18n.xml and refreshes it from its manifest.
    if (file !== 'sitemap-i18n.xml') outputs.set(file, content);
  }
  return { outputs, selection, ambiguous };
}

function main() {
  const { outputs, selection, ambiguous } = buildOutputs(readSourceData(), loadEnginePageConfig(), readEngineUrlRegistry());
  const stale = [...outputs].filter(([file, content]) => {
    const target = path.join(ROOT_DIR, file);
    return !fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(content));
  });
  if (process.argv.includes('--check')) {
    if (stale.length) throw new Error(`Engine pages are stale. Run npm run engines:pages:generate.\n${stale.map(([file]) => file).join('\n')}`);
    console.log('Generated engine pages are up to date.');
  } else {
    for (const [file, content] of stale) fs.writeFileSync(path.join(ROOT_DIR, file), content);
  }
  const { selected, eligible, skipped, reserved, capped } = selection;
  const skippedCount = Object.values(skipped).reduce((sum, count) => sum + count, 0);
  console.log(`Engine pages: ${selected.length} selected from ${eligible} eligible, ${skippedCount} skipped by policy, ${reserved} held for manual pages, ${capped} beyond the cap.`);
  console.log(`Policy details: ${Object.entries(skipped).map(([reason, count]) => `${reason} (${count})`).join('; ')}`);
  console.log(`Disambiguated paths: ${selected.filter((entry) => entry.disambiguated).length}. Ambiguous route keys skipped: ${ambiguous.join(', ') || 'none'}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
