import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const { escapeHtml } = createRequire(import.meta.url)('../assets/js/pcd-security.js');
export const publicOrigin = 'https://d3orient.com';
export const sitemapChildren = ['sitemap-core.xml', 'sitemap-pcd.xml', 'sitemap-engines.xml', 'sitemap-i18n.xml'];

export function isUtilityPage(html) {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].some(([meta]) => {
    const name = meta.match(/\sname\s*=\s*(["'])(.*?)\1/i)?.[2];
    const directives = meta.match(/\scontent\s*=\s*(["'])(.*?)\1/i)?.[2];
    return name?.toLowerCase() === 'robots'
      && directives?.toLowerCase().split(/[\s,]+/).some((directive) => ['noindex', 'none'].includes(directive));
  });
}

export function isRedirectPage(html) {
  return /<body\b[^>]*\sdata-redirect-to\s*=\s*(?:"[^"]+"|'[^']+')/i.test(html);
}

export function htmlFiles(root, directory = '.') {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const relativePath = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(root, relativePath);
    return entry.isFile() && entry.name.endsWith('.html') ? [relativePath] : [];
  });
}

const xmlStart = '<?xml version="1.0" encoding="UTF-8"?>';
const sitemapNamespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';

function sitemapXml(type, entry, urls) {
  return [xmlStart, `<${type} xmlns="${sitemapNamespace}">`,
    ...urls.map((url) => `  <${entry}><loc>${escapeHtml(url)}</loc></${entry}>`), `</${type}>`, ''].join('\n');
}

export function sitemapOutputs(root, siteFiles, { pcdPages, enginePages, i18nPages, plannedDtcPages }) {
  const mappedPaths = new Set([...pcdPages, ...enginePages, ...i18nPages].map(({ path }) => path));
  const core = siteFiles.filter((file) => {
    if (mappedPaths.has(file) || file.startsWith('pcd/') || file.startsWith('engines/')) return false;
    if (plannedDtcPages && file.startsWith('dtc/')) return false;
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    return !isUtilityPage(html) && !isRedirectPage(html);
  });
  if (plannedDtcPages) core.push(...plannedDtcPages.map(({ path }) => path));
  const contents = [core, ...[pcdPages, enginePages, i18nPages].map((pages) => pages.map((entry) => entry.path))];
  const urls = (files) => files.map((file) => file === 'index.html' ? publicOrigin + '/' : publicOrigin + '/' + file).sort();
  return new Map([...sitemapChildren.map((child, index) => [child, sitemapXml('urlset', 'url', urls(contents[index]))]),
    ['sitemap.xml', sitemapXml('sitemapindex', 'sitemap', sitemapChildren.map((file) => publicOrigin + '/' + file))]]);
}
