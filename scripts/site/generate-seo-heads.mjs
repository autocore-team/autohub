import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicOrigin } from '../site-sitemaps.mjs';
import { coreGraph, isPreviewPng, previewImages, readHead, renderSeoHead, seoBlock } from './seo-head.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const absolute = (file) => path.join(root, file);
const read = (file) => fs.readFileSync(absolute(file), 'utf8');

export const corePages = new Map([
  ['index.html', 'Home'],
  ['tire-calculator.html', 'Tire & Rim Calculator'],
  ['pcd.html', 'PCD Database'],
  ['fuel.html', 'Fuel Cost Calculator'],
  ['diagnostics.html', 'Diagnostics'],
  ['engines.html', 'Engine Database'],
  ['oil-guide.html', 'Oil Guide'],
  ['guides.html', 'Guides'],
  ['about.html', 'About'],
  ['contact.html', 'Contact'],
  ['privacy.html', 'Privacy Policy'],
  ['affiliate-disclosure.html', 'Affiliate Disclosure'],
  ['wheel-fitment-basics.html', 'Wheel Fitment Basics'],
  ['engines/volvo-b5202.html', 'Volvo B5202S']
]);

function updateHead(source, html, name) {
  const { head, title, description, canonical, links, ld } = readHead(html);
  const expectedCanonical = source === 'index.html' ? `${publicOrigin}/` : `${publicOrigin}/${source}`;
  if (!title || !description || canonical !== expectedCanonical || links.filter((link) => link.get('rel') === 'canonical').length !== 1) {
    throw new Error(`${source} needs an existing title, description and expected canonical.`);
  }
  const existing = [...head.matchAll(seoBlock)];
  if (existing.length > 1 || (head.match(/<!-- seo:(?:start|end) -->/g) ?? []).length !== existing.length * 2) {
    throw new Error(`${source} has duplicate or unbalanced SEO markers.`);
  }
  const b5202 = source === 'engines/volvo-b5202.html';
  const unmanaged = head.replace(seoBlock, '');
  if (readHead(unmanaged).ld.length !== Number(b5202) || (b5202 && ld.length !== 1)) {
    throw new Error(`${source} has an unexpected number of unmanaged JSON-LD scripts.`);
  }
  const newline = html.includes('\r\n') ? '\r\n' : '\n';
  const relative = path.posix.relative(path.posix.dirname(source), '.');
  const block = renderSeoHead({
    title, description, canonical, relative: relative ? relative + '/' : '',
    image: source === 'tire-calculator.html' ? 'tire-calculator' : 'default',
    graph: coreGraph(source, html, { canonical, title, description }, name)
  }).replaceAll('\n', newline);
  if (existing.length) return html.replace(seoBlock, () => block.trimStart());

  const canonicalTag = head.match(/<link rel="canonical" href="[^"]+">/);
  if (!canonicalTag) throw new Error(`${source} has no supported canonical insertion point.`);
  const marker = '<!-- hreflang:end -->';
  const alternateEnd = head.indexOf(marker);
  const index = alternateEnd === -1 ? canonicalTag.index + canonicalTag[0].length : alternateEnd + marker.length;
  const after = head.slice(index);
  const updated = head.slice(0, index) + newline + block + (after.startsWith(newline) ? '' : newline) + after;
  return html.replace(head, () => updated);
}

function main() {
  // Fail before generating HTML if either asset behind the absolute preview URLs is missing or invalid.
  for (const file of previewImages) {
    if (!fs.existsSync(absolute(file)) || !isPreviewPng(fs.readFileSync(absolute(file)))) {
      throw new Error(`${file} must be a complete 1200×630 PNG. Export it with assets/og/render.html and commit it.`);
    }
  }
  const manualPcd = JSON.parse(read('data/pcd/pages-manifest.json')).pages
    .filter(({ origin }) => origin === 'manual').map(({ path }) => [path]);
  // This writer owns the core and hand-maintained PCD head blocks. Each page generator owns its own copies.
  const stale = [...corePages, ...manualPcd].flatMap(([source, name]) => {
    const original = read(source);
    const updated = updateHead(source, original, name);
    return original === updated ? [] : [[source, updated]];
  });
  if (process.argv.includes('--check') && stale.length) {
    throw new Error(`SEO heads are stale. Run npm run seo:generate.\n${stale.map(([file]) => file).join('\n')}`);
  }
  for (const [file, html] of stale) fs.writeFileSync(absolute(file), html);
  console.log(`SEO heads are current for ${corePages.size} core and ${manualPcd.length} manual PCD pages; both PNG assets are valid.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
