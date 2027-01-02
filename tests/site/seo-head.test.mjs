import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { htmlFiles, isRedirectPage, isUtilityPage, publicOrigin, sitemapChildren } from '../../scripts/site-sitemaps.mjs';
import { assertPublishedHead, decodeHtml, isPreviewPng, previewImages, readHead, seoBlock } from '../../scripts/site/seo-head.mjs';
import { corePages } from '../../scripts/site/generate-seo-heads.mjs';
import { planReferencePublication } from '../../scripts/dtc/generate-reference-pages.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pcdManifest = 'data/pcd/pages-manifest.json';
const pcd = JSON.parse(read(pcdManifest)).pages;
const engines = JSON.parse(read('data/engines/pages-manifest.json')).pages;
const variants = JSON.parse(read('data/i18n/pages-manifest.json')).pages;
const manualPcd = pcd.filter(({ origin }) => origin === 'manual').map(({ path }) => path);
const generated = [...pcd, ...engines].filter(({ origin }) => origin === 'generated');
const legacyGuide = 'engines/volvo-b5202.html';
const paths = htmlFiles(root);
const content = paths.filter((file) => {
  const html = read(file);
  return !isUtilityPage(html) && !isRedirectPage(html);
});
const expectedContent = new Set([
  ...corePages.keys(),
  ...[...pcd, ...engines, ...variants, ...planReferencePublication().pages].map(({ path }) => path)
]);
assert.deepEqual(new Set(content), expectedContent);
assert.equal(corePages.size, 14);
assert.equal(manualPcd.length, 7);
assert.equal(generated.length, 270);
assert.equal(variants.length, 9);

for (const image of previewImages) {
  const png = fs.readFileSync(path.join(root, image));
  assert.ok(isPreviewPng(png), image);
  assert.equal(isPreviewPng(png.subarray(0, -1)), false, image);
}
assert.ok(fs.existsSync(path.join(root, 'favicon.svg')));
const assets = new Set([...previewImages, 'favicon.svg']);
for (const file of content) {
  const html = read(file);
  assertPublishedHead(html, file, (asset) => assets.has(asset));
  const head = readHead(html);
  const path = file === 'index.html' ? '/' : `/${file}`;
  assert.equal(head.canonical, `${publicOrigin}${path}`);
  assert.equal(head.meta.get('og:url')[0], head.canonical);
  assert.ok(head.head.indexOf('<!-- seo:start -->') > head.head.indexOf('rel="canonical"'), file);
  if (head.head.includes('<!-- hreflang:end -->')) {
    assert.ok(head.head.indexOf('<!-- seo:start -->') > head.head.indexOf('<!-- hreflang:end -->'), file);
  }
}
console.log(`PASS ${content.length} SEO heads have valid local PNG previews, exact canonicals, favicon, Twitter card and unique metadata`);

const graphFor = (file) => {
  const value = JSON.parse(readHead(read(file)).ld[0][1]);
  assert.equal(value['@context'], 'https://schema.org', file);
  return value['@graph'];
};
const types = (file) => graphFor(file).map((node) => node['@type']);
const notes = (file) => ['noteDiameter', 'noteOffset', 'noteSpeed'].map((key) =>
  decodeHtml(read(file).match(new RegExp(`<p data-i18n="${key}">([^<]+)</p>`))[1]));
const faq = (file) => graphFor(file).find((node) => node['@type'] === 'FAQPage');
const faqAnswers = (file) => faq(file).mainEntity.map((question) => question.acceptedAnswer.text);
assert.deepEqual(types('index.html'), ['WebSite', 'Organization']);
assert.deepEqual(types('tire-calculator.html'), ['WebApplication', 'BreadcrumbList', 'FAQPage']);
const application = graphFor('tire-calculator.html')[0];
assert.deepEqual(application.inLanguage, ['en', 'es', 'fr', 'de']);
assert.equal(application.browserRequirements, 'Requires JavaScript');
assert.equal(application.operatingSystem, 'Any');
assert.equal(application.isAccessibleForFree, true);
assert.equal(application.applicationCategory, 'UtilitiesApplication');
assert.deepEqual(application.offers, { '@type': 'Offer', price: 0, priceCurrency: 'USD' });
assert.deepEqual(faq('tire-calculator.html').mainEntity.map(({ name }) => name), [
  'What tire diameter difference is safe?',
  'How do rim width and offset affect clearance?',
  'How does tire size change the speedometer reading?'
]);
assert.deepEqual(faqAnswers('tire-calculator.html'), notes('tire-calculator.html'));
for (const file of ['pcd.html', 'fuel.html', 'engines.html', 'oil-guide.html']) {
  assert.deepEqual(types(file), ['WebApplication', 'BreadcrumbList'], file);
}
for (const file of ['diagnostics.html', 'guides.html', 'wheel-fitment-basics.html', 'about.html', 'contact.html', 'privacy.html', 'affiliate-disclosure.html']) {
  assert.deepEqual(types(file), ['WebPage', 'BreadcrumbList'], file);
}
for (const file of manualPcd) assert.deepEqual(types(file), ['BreadcrumbList'], file);
for (const { path: file } of generated) {
  assert.deepEqual(types(file), ['BreadcrumbList'], file);
  const items = graphFor(file)[0].itemListElement;
  const pcd = file.startsWith('pcd/');
  assert.equal(items.length, 4, file);
  assert.deepEqual(items.map(({ position }) => position), [1, 2, 3, 4], file);
  assert.equal(items[0].item, `${publicOrigin}/`, file);
  assert.equal(items[1].item, `${publicOrigin}/${pcd ? 'pcd' : 'engines'}.html`, file);
  const maker = new URL(items[2].item);
  assert.equal(maker.origin + maker.pathname, items[1].item, file);
  assert.match(maker.hash, pcd ? /^#make-/ : /^#engine-/);
  assert.ok(read(maker.pathname.slice(1)).includes(`id="${maker.hash.slice(1)}"`), file);
  assert.equal(items[3].item, `${publicOrigin}/${file}`, file);
}
const original = readHead(read(legacyGuide)).ld[0][0].replaceAll('\r\n', '\n');
assert.equal(createHash('sha256').update(original).digest('hex'),
  '79754b802916b4a43878739d140d86ba4c25f68839438a67fddc78aa0335ddea');
console.log('PASS Structured data types, real breadcrumb destinations, calculator FAQ notes, and original B5202 JSON-LD');

const retained = ['og:image', 'og:image:alt', 'og:image:width', 'og:image:height', 'og:type', 'og:site_name', 'twitter:image', 'twitter:card'];
for (const { source, path: file, lang } of variants) {
  const variant = readHead(read(file));
  const base = readHead(read(source));
  assert.deepEqual(variant.meta.get('og:locale'), [{ es: 'es_ES', fr: 'fr_FR', de: 'de_DE' }[lang]], file);
  for (const key of retained) assert.deepEqual(variant.meta.get(key), base.meta.get(key), file + ' ' + key);
  assert.notEqual(variant.meta.get('og:description')[0], base.meta.get('og:description')[0], file);
  assert.deepEqual(types(file), types(source), file);
  for (const node of graphFor(file)) {
    if ('inLanguage' in node) assert.equal(node.inLanguage, lang, file);
    if ('url' in node) assert.equal(node.url, variant.canonical, file);
    if (node['@type'] === 'BreadcrumbList') {
      assert.equal(node.itemListElement[0].item, `${publicOrigin}/${lang}/index.html`, file);
      assert.equal(node.itemListElement.at(-1).item, variant.canonical, file);
    }
  }
  if (source === 'tire-calculator.html') assert.deepEqual(faqAnswers(file), notes(file), file);
}
console.log('PASS All nine variants localize OG, Twitter and structured data while preserving preview metadata');

const sitemapXml = ['sitemap.xml', ...sitemapChildren].map(read).join('\n');
for (const [file, robots] of [['404.html', 'noindex, follow'], ['assets/og/render.html', 'noindex, nofollow']]) {
  const html = read(file);
  assert.ok(isUtilityPage(html), file);
  assert.deepEqual(readHead(html).meta.get('robots'), [robots], file);
  assert.ok(!html.includes('hreflang=') && readHead(html).ld.length === 0, file);
  assert.ok(!sitemapXml.includes(`${publicOrigin}/${file}`), file);
}
console.log('PASS Custom 404 and PNG exporter are excluded from indexing and every sitemap');

const script = 'scripts/site/generate-seo-heads.mjs';
const outputPaths = [...corePages.keys(), ...manualPcd];
const inputs = [...outputPaths, script, 'scripts/site/seo-head.mjs', 'scripts/site-sitemaps.mjs',
  'assets/js/pcd-security.js', pcdManifest, ...previewImages];
const tempParent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(tempParent, 'autohub-seo-'));
const run = (...args) => execFileSync(process.execPath, [script, ...args], { cwd: temp, encoding: 'utf8' });
try {
  for (const file of inputs) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  const home = path.join(temp, 'index.html');
  fs.writeFileSync(home, read('index.html').replace('name="theme-color" content="#0f766e"', 'name="theme-color" content="#fff"'));
  const stale = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(stale.status, 1, stale.stderr);
  assert.match(stale.stderr, /SEO heads are stale[\s\S]+index\.html/);
  for (let count = 0; count < 2; count += 1) {
    run();
    for (const file of outputPaths) {
      assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
    }
  }
  assert.match(run('--check'), /both PNG assets are valid/);
  const preview = path.join(temp, previewImages[1]);
  fs.renameSync(preview, preview + '.missing');
  const missing = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stderr, /assets\/og\/tire-calculator\.png must be a complete/);
  fs.renameSync(preview + '.missing', preview);
  fs.writeFileSync(home, read('index.html').replace(seoBlock, (block) => block + '\n' + block));
  const duplicate = spawnSync(process.execPath, [script, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(duplicate.status, 1, duplicate.stderr);
  assert.match(duplicate.stderr, /duplicate or unbalanced SEO markers/);
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), tempParent);
  assert.match(path.basename(cleanup), /^autohub-seo-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS SEO generation is byte-stable and rejects drift, duplicated markers and a missing PNG');
