import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildPagePaths, isPublishable, loadPageConfig, selectPublishableRecords } from './page-selection.mjs';
import { loadPcdSource, root, validatePcdData } from './validate-pcd-data.mjs';
import { generatedMarker, renderPcdPage } from './pcd-page-template.mjs';

const { escapeHtml } = createRequire(import.meta.url)('../../assets/js/pcd-security.js');
const origin = 'https://d3orient.com';
const manifestPath = 'data/pcd/pages-manifest.json';
const templatePath = 'pcd/bmw/e46.html';
function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function isUtilityPage(html) {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].some(([meta]) => {
    const name = meta.match(/\sname\s*=\s*(["'])(.*?)\1/i)?.[2];
    const directives = meta.match(/\scontent\s*=\s*(["'])(.*?)\1/i)?.[2];
    return name?.toLowerCase() === 'robots'
      && directives?.toLowerCase().split(/[\s,]+/).some((directive) => ['noindex', 'none'].includes(directive));
  });
}

function htmlFiles(directory) {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const relativePath = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(relativePath);
    return entry.isFile() && entry.name.endsWith('.html') ? [relativePath] : [];
  });
}

function templateShell() {
  const template = read(templatePath);
  const header = template.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0];
  const footer = template.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
  if (!header || !footer) throw new Error(`The shared PCD header or footer is missing from ${templatePath}.`);
  return { header, footer };
}

const xmlStart = '<?xml version="1.0" encoding="UTF-8"?>';
const sitemapNamespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const sitemapChildren = ['sitemap-core.xml', 'sitemap-pcd.xml'];

function sitemapXml(type, entry, urls) {
  return [xmlStart, `<${type} xmlns="${sitemapNamespace}">`,
    ...urls.map((url) => `  <${entry}><loc>${escapeHtml(url)}</loc></${entry}>`), `</${type}>`, ''].join('\n');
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
    if (isUtilityPage(html)) throw new Error(`Manual PCD page ${path} is marked noindex.`);
    return { path, origin: 'manual', recordId: recordIds[0] ?? null };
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
  const siteFiles = htmlFiles('.');
  const previous = fs.existsSync(path.join(root, manifestPath)) ? JSON.parse(read(manifestPath)) : { pages: [] };
  const previousEntries = Array.isArray(previous) ? previous : previous.pages;
  const previouslyGenerated = new Set(previousEntries.filter((entry) => (entry.origin ?? entry.mode) === 'generated').map((entry) => entry.path));
  const obsolete = [];
  for (const file of siteFiles.filter((file) => file.startsWith('pcd/'))) {
    const entry = manifestByPath.get(file);
    if (entry?.origin === 'manual') continue;
    const marked = read(file).startsWith(`<!doctype html>\n${generatedMarker}\n`);
    if (!entry) {
      if (!previouslyGenerated.has(file) || !marked) throw new Error(`Orphan PCD page: ${file}.`);
      obsolete.push(file);
    } else if (!marked) {
      throw new Error(`Refusing to overwrite an unmarked PCD page: ${file}.`);
    }
  }

  const outputs = new Map();
  for (const { path: pagePath, record } of selected) {
    const { holes, diameterMm } = record.boltPattern;
    const hasBoltPage = fs.existsSync(path.join(root, `pcd/bolt-pattern/${holes}x${diameterMm}.html`));
    outputs.set(pagePath, renderPcdPage(record, { pagePath, shell, hasBoltPage }));
  }
  const coreUrls = siteFiles.filter((file) => !file.startsWith('pcd/') && !isUtilityPage(read(file)))
    .map((file) => file === 'index.html' ? `${origin}/` : `${origin}/${file}`).sort();
  const pcdUrls = entries.map((entry) => `${origin}/${entry.path}`);
  outputs.set(manifestPath, `${JSON.stringify({ schemaVersion: 1, batch: config.batch, pages: entries }, null, 2)}\n`);
  outputs.set(sitemapChildren[0], sitemapXml('urlset', 'url', coreUrls));
  outputs.set(sitemapChildren[1], sitemapXml('urlset', 'url', pcdUrls));
  outputs.set('sitemap.xml', sitemapXml('sitemapindex', 'sitemap', sitemapChildren.map((file) => `${origin}/${file}`)));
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
