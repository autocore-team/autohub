import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ROOT_DIR, readSourceData, readText, stableJson } from './lib.mjs';
import { validateEngineData } from './validate-engine-data.mjs';
import { buildEngineRoutes, loadEnginePageConfig, selectEnginePages } from './engine-page-selection.mjs';
import { generatedMarker, renderEnginePage } from './engine-page-template.mjs';
import { engineRelatedBlock } from '../site/link-graph.mjs';
import { htmlFiles, isUtilityPage, sitemapOutputs } from '../site-sitemaps.mjs';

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
  const template = read('engines/volvo-b5202.html').replaceAll('\r\n', '\n');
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

function buildOutputs(source, config) {
  const { errors } = validateEngineData(source);
  if (errors.length) throw new Error(`Engine source validation failed:\n${errors.join('\n')}`);
  const enginesHtml = read('engines.html');
  const manualRoutes = readManualRoutes(enginesHtml);
  for (const { path: file, recordId } of config.manualPages) {
    if (manualRoutes[recordId] !== file || !source.records.some((record) => record.id === recordId) || isUtilityPage(read(file))) {
      throw new Error(`Invalid manual engine page: ${file} (${recordId}).`);
    }
  }
  const selection = selectEnginePages(source.records, config);
  const { selected } = selection;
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
  const previousPaths = new Set(previous.filter((entry) => entry.origin === 'generated').map((entry) => entry.path));
  const files = htmlFiles(ROOT_DIR);
  const obsolete = [];
  for (const file of files.filter((file) => file.startsWith('engines/'))) {
    if (entries.get(file)?.origin === 'manual') continue;
    const marked = read(file).startsWith(`<!doctype html>\n${generatedMarker}\n`);
    if (!marked) throw new Error(`Refusing to overwrite an unmarked engine page: ${file}.`);
    if (!entries.has(file)) {
      if (!previousPaths.has(file)) throw new Error(`Engine page is missing from the manifest: ${file}.`);
      obsolete.push(file);
    }
  }

  const shell = readEngineShell();
  const labels = readEnglishLabels(enginesHtml);
  const records = new Map(source.records.map((record) => [record.id, record]));
  const outputs = new Map(selected.map(({ record, path: pagePath, disambiguated }) => {
    // This generator owns related blocks in generated engine pages.
    const relatedBlock = engineRelatedBlock(record, pages, records, { source: pagePath, localized: false });
    return [pagePath, renderEnginePage(record, { pagePath, shell, labels, oilLinks: oilLinksFor(record), disambiguated, relatedBlock })];
  }));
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
  return { outputs, obsolete, selection, ambiguous };
}

function main() {
  const { outputs, obsolete, selection, ambiguous } = buildOutputs(readSourceData(), loadEnginePageConfig());
  const stale = [...outputs].filter(([file, content]) => {
    const target = path.join(ROOT_DIR, file);
    return !fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(content));
  });
  if (process.argv.includes('--check')) {
    const changed = [...stale.map(([file]) => file), ...obsolete];
    if (changed.length) throw new Error(`Engine pages are stale. Run npm run engines:pages:generate.\n${changed.join('\n')}`);
    console.log('Generated engine pages are up to date.');
  } else {
    for (const [file, content] of stale) fs.writeFileSync(path.join(ROOT_DIR, file), content);
    for (const file of obsolete) fs.unlinkSync(path.join(ROOT_DIR, file));
  }
  const { selected, eligible, skipped, reserved, capped } = selection;
  const skippedCount = Object.values(skipped).reduce((sum, count) => sum + count, 0);
  console.log(`Engine pages: ${selected.length} selected from ${eligible} eligible, ${skippedCount} skipped by policy, ${reserved} held for manual pages, ${capped} beyond the cap.`);
  console.log(`Policy details: ${Object.entries(skipped).map(([reason, count]) => `${reason} (${count})`).join('; ')}`);
  console.log(`Disambiguated paths: ${selected.filter((entry) => entry.disambiguated).length}. Ambiguous route keys skipped: ${ambiguous.join(', ') || 'none'}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
