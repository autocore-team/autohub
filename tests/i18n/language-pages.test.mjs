import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runPageLocalization } from '../../scripts/i18n/localization-runtime.mjs';
import { decodeHtml, hreflangLinks, localizedNodes, readPageDictionary, readShellDictionary, renderLanguagePage, supportedLanguages, trimDescription, withHreflang } from '../../scripts/i18n/render-language-page.mjs';
import { htmlFiles, publicOrigin, sitemapChildren } from '../../scripts/site-sitemaps.mjs';
import { seoBlock } from '../../scripts/site/seo-head.mjs';
import { managedBlock } from '../../scripts/site/link-graph.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const config = JSON.parse(read('data/i18n/pages.config.json'));
const manifestPath = 'data/i18n/pages-manifest.json';
const pcdManifestPath = 'data/pcd/pages-manifest.json';
const engineManifestPath = 'data/engines/pages-manifest.json';
const manifest = JSON.parse(read(manifestPath));
const pcd = JSON.parse(read(pcdManifestPath)).pages;
const engines = JSON.parse(read(engineManifestPath)).pages;
const enOnly = new Set([...pcd.map(({ path }) => path), ...engines.filter((entry) => !entry.localized).map(({ path }) => path)]);
const sources = new Set(config.pages.map(({ source }) => source));
const shell = readShellDictionary(read('assets/js/site-shell.js'));
const pages = new Map(manifest.pages.map((entry) => [entry.path, entry]));
assert.equal(pages.size, config.pages.length * config.languages.length);
assert.deepEqual([...pages.keys()], [...pages.keys()].sort());

const home = config.pages.find((entry) => entry.source === 'index.html');
const homeHtml = read(home.source);
const homeContext = { page: home, shell, sources, enOnly };
assert.throws(() => renderLanguagePage(homeHtml.replace(/(fr: \{\s*)pageTitle: '[^']+',/, '$1'), 'fr', homeContext),
  /index\.html: fr missing keys \[pageTitle\]/);
assert.throws(() => renderLanguagePage(homeHtml.replace(/(data-i18n="heroTitle">)([^<]+)/, '$1<b>$2</b>'), 'de', homeContext),
  /data-i18n="heroTitle" contains child markup/);
console.log('PASS Translation gate names missing keys and rejects child markup');

const portalKeys = ['insideTitle', 'insideLead', 'verifyLink', 'browseTitle', 'browseLead'];
const portalDictionary = readPageDictionary(homeHtml);
const browseHrefs = (html, file) => [...managedBlock(html, 'browse', file).matchAll(/<a href="([^"]+)"/g)]
  .map(([, href]) => href);
const homeBrowseHrefs = browseHrefs(homeHtml, 'index.html');
assert.equal(homeBrowseHrefs.length, 19);
for (const lang of supportedLanguages) {
  const file = lang === 'en' ? 'index.html' : `${lang}/index.html`;
  const html = read(file);
  const dictionary = portalDictionary[lang];
  const nodes = localizedNodes(html);
  for (const key of portalKeys) {
    const matches = nodes.filter((node) => node.binding === 'data-i18n' && node.key === key);
    assert.equal(matches.length, 1, `${file} ${key}`);
    assert.ok(dictionary[key]?.trim() && !matches[0].hasChildren, `${file} ${key}`);
    assert.equal(decodeHtml(matches[0].text), dictionary[key], `${file} ${key}`);
  }
  const length = Array.from(dictionary.metaDescription).length;
  assert.ok(length >= 80 && length <= 160, file);
  assert.ok(Array.from(dictionary.pageTitle).length <= 60, file);
  if (lang !== 'en') assert.deepEqual(browseHrefs(html, file), homeBrowseHrefs.map((href) => `..${href}`), file);
}
console.log('PASS Portal copy is plain text in all four languages and localized browse links resolve from each variant');

assert.equal(trimDescription('  Keep \n this  description. ', 22), 'Keep this description.');
assert.equal(trimDescription('First. Second! Third sentence continues.', 14), 'First. Second!');
assert.equal(trimDescription('First? Second sentence continues.', 8), 'First?');
assert.equal(trimDescription('Word boundary matters here', 14), 'Word boundary…');
assert.equal(trimDescription('Word boundary matters here', 13), 'Word…');
assert.equal(trimDescription('3.14 measurement', 3), '');
assert.equal(trimDescription('OversizedWord', 5), '');
assert.equal(trimDescription('🚗 🛞 next', 4), '🚗 🛞…');
console.log('PASS Description trim collapses whitespace, keeps complete sentences, or cuts at a word boundary');

assert.throws(() => renderLanguagePage(homeHtml, 'es', {
  ...homeContext, page: { ...home, head: { ...home.head, metaMode: 'static-key' } }
}), /index\.html .*metaMode is static-key, inline description behavior is runtime/);
assert.throws(() => renderLanguagePage(homeHtml.replace("metaDescription.setAttribute('content', t('metaDescription'))", 'void metaDescription'), 'es', homeContext),
  /index\.html .*metaMode is runtime, inline description behavior is static-key/);
assert.throws(() => renderLanguagePage(homeHtml.replace(/metaDescription: '[^']+'/, "metaDescription: 'Too short.'"), 'es', homeContext),
  /index\.html \(en\): metaDescription is 10 characters after trimming; expected 80–160/);
assert.throws(() => renderLanguagePage(homeHtml.replace(/metaDescription: '[^']+'/, "metaDescription: ''"), 'es', homeContext),
  /index\.html: en missing keys \[metaDescription\]/);
console.log('PASS Head gate detects metadata writes, missing keys and descriptions below the minimum');

const headHtml = (html) => html.match(/<head>[\s\S]*?<\/head>/)[0];
const withoutAlternates = (html) => html.replace(/\r?\n  <!-- hreflang:start -->[\s\S]*?<!-- hreflang:end -->/, '');
const metaContents = (html, attribute, name) =>
  [...headHtml(html).matchAll(new RegExp(`<meta ${attribute}="${name}" content="([^"]*)"[^>]*>`, 'g'))]
    .map(([, content]) => decodeHtml(content));
const images = '  <meta property="og:image" content="https://d3orient.com/shared.png">\n'
  + '  <meta name="twitter:image" content="https://d3orient.com/shared.png">';
const socialFixture = homeHtml.replace(seoBlock, '').replace('  <title>',
  `  <meta property="og:title" content="Original title">\n${images}\n  <title>`);
const socialRendered = renderLanguagePage(socialFixture, 'fr', homeContext);
assert.ok(headHtml(socialRendered).includes(images));
assert.deepEqual(metaContents(socialRendered, 'property', 'og:title'), [readPageDictionary(homeHtml).fr.pageTitle]);

const alternates = (html) => {
  const blocks = [...html.matchAll(/<!-- hreflang:start -->([\s\S]*?)<!-- hreflang:end -->/g)];
  assert.equal(blocks.length, 1);
  return [...blocks[0][1].matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
    .map(([, lang, href]) => [lang, href]);
};

for (const page of config.pages) {
  const { source } = page;
  const html = read(source);
  const sourceNodes = localizedNodes(html).filter((node) => node.binding === 'data-i18n');
  const translations = readPageDictionary(html);
  assert.equal(withHreflang(html, source), html);
  assert.deepEqual(alternates(html), hreflangLinks(source));
  const scripts = source === 'pcd.html' ? ['assets/js/pcd-security.js', 'assets/js/pcd-search.js'].map(read) : [];
  for (const lang of supportedLanguages) {
    const nodes = sourceNodes.map(({ key }) => ({ dataset: { i18n: key }, textContent: '' }));
    const runtime = runPageLocalization(html, source, lang, { nodes, externalScripts: scripts });
    assert.equal(runtime.document.title, `${page.titlePrefix ?? ''}${translations[lang][page.titleKey]}${page.titleSuffix}`);
    assert.equal(runtime.document.documentElement.lang, lang);
    const { metaMode, descriptionKey, minDescriptionChars, maxDescriptionChars, ogLocale } = page.head;
    const description = trimDescription(translations[lang][descriptionKey], maxDescriptionChars);
    assert.ok(Array.from(description).length >= minDescriptionChars && Array.from(description).length <= maxDescriptionChars, `${source} ${lang}`);
    if (metaMode === 'static-key') {
      assert.equal(descriptionKey, 'metaDescription', source);
      assert.equal(description, translations[lang].metaDescription, `${source} ${lang} should fit without trimming`);
    }
    assert.equal(runtime.writesDescription, metaMode === 'runtime');
    if (lang === 'en') continue;
    const file = `${lang}/${source}`;
    assert.deepEqual(pages.get(file), { path: file, source, lang, origin: 'generated' });
    const variant = read(file);
    const found = localizedNodes(variant);
    const actualText = found.filter((node) => node.binding === 'data-i18n').map((node) => [node.key, decodeHtml(node.text)]);
    assert.deepEqual(actualText, nodes.map((node) => [node.dataset.i18n, node.textContent]), file);
    for (const item of found.filter((node) => node.binding === 'data-shell-i18n')) {
      assert.equal(decodeHtml(item.text), shell[lang][item.key], `${file} shell ${item.key}`);
    }
    for (const [key, text] of actualText) {
      if (translations[lang][key] !== translations.en[key]) assert.notEqual(text, translations.en[key], `${file} ${key}`);
    }
    assert.equal(decodeHtml(variant.match(/<title>([^<]+)<\/title>/)[1]), runtime.document.title);
    if (metaMode === 'runtime') assert.deepEqual(metaContents(variant, 'name', 'description'), [runtime.meta.content], file);
    const canonical = `${publicOrigin}/${file}`;
    assert.deepEqual(metaContents(variant, 'name', 'description'), [description], file);
    assert.deepEqual(metaContents(variant, 'property', 'og:description'), [description], file);
    assert.deepEqual(metaContents(variant, 'name', 'twitter:description'), [description], file);
    assert.deepEqual(metaContents(variant, 'property', 'og:title'), [runtime.document.title], file);
    assert.deepEqual(metaContents(variant, 'name', 'twitter:title'), [runtime.document.title], file);
    assert.deepEqual(metaContents(variant, 'property', 'og:locale'), [ogLocale[lang]], file);
    assert.deepEqual(metaContents(variant, 'property', 'og:url'), [canonical], file);
    assert.deepEqual(metaContents(variant, 'property', 'og:image'), metaContents(html, 'property', 'og:image'), file);
    assert.deepEqual(metaContents(variant, 'name', 'twitter:image'), metaContents(html, 'name', 'twitter:image'), file);
    for (const id of Object.keys(page.placeholders ?? {})) {
      const input = variant.match(new RegExp(`<input id="${id}"[^>]+>`))[0];
      assert.equal(decodeHtml(input.match(/placeholder="([^"]+)"/)[1]), runtime.elements.get(id).placeholder);
    }
    assert.deepEqual(alternates(variant), alternates(html));
    assert.ok(variant.includes(`<link rel="canonical" href="${publicOrigin}/${file}">`));
    assert.match(variant, /<meta name="robots" content="index, follow">/);
    assert.ok(variant.indexOf('lang-variant.js') < variant.indexOf('site-shell.js'));
    assert.equal(JSON.stringify(readPageDictionary(variant)), JSON.stringify(translations));
    for (const [, href] of variant.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#|\?)|\$\{/i.test(href)) continue;
      assert.ok(fs.existsSync(path.resolve(root, lang, decodeHtml(href).split(/[?#]/)[0])), `${file} ${href}`);
    }
    const links = [...variant.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/g)];
    for (const target of sources) assert.ok(links.some(([, href]) => href === target), `${file} missing sibling ${target}`);
    for (const [link, href] of links) {
      if (enOnly.has(href.replace(/^\.\.\//, '').split(/[?#]/)[0])) assert.match(link, /\bdata-no-lang\b/);
    }
  }
}
console.log('PASS Localized content matches client localization; descriptions and social metadata match the head policy');
console.log('PASS Relative assets and links resolve; same-language siblings, EN-only exclusions and reciprocal hreflang are present');

const routes = { en: '../tire-calculator.html', es: 'tire-calculator.html', fr: '../fr/tire-calculator.html', de: '../de/tire-calculator.html' };
const router = read('assets/js/lang-variant.js');
function runRouter(url, mapping = JSON.stringify(routes)) {
  const visits = [];
  const doc = { documentElement: { lang: 'es', dataset: { langVariants: mapping } },
    addEventListener(type, handler, capture) { assert.equal(type, 'click'); assert.equal(capture, true); this.click = handler; } };
  vm.runInNewContext(router, {
    URL, document: doc,
    window: { location: { href: url, assign: (target) => visits.push(['click', target]), replace: (target) => visits.push(['redirect', target]) } }
  });
  return { visits, listener: doc.click };
}
const url = 'https://d3orient.com/es/tire-calculator.html?w1=205&p1=55&w2=225&tag=one&tag=two&lang=fr#results';
const redirected = runRouter(url);
assert.deepEqual(redirected.visits, [['redirect', 'https://d3orient.com/fr/tire-calculator.html?w1=205&p1=55&w2=225&tag=one&tag=two#results']]);
assert.equal(redirected.listener, undefined);
const switched = runRouter(url.replace('lang=fr', 'lang=es'));
const stopped = [];
switched.listener({
  target: { closest() { return { dataset: { lang: 'de' } }; } },
  preventDefault() { stopped.push('prevented'); },
  stopImmediatePropagation() { stopped.push('stopped'); }
});
assert.deepEqual(stopped, ['prevented', 'stopped']);
assert.deepEqual(switched.visits, [['click', 'https://d3orient.com/de/tire-calculator.html?w1=205&p1=55&w2=225&tag=one&tag=two#results']]);
const rootRoute = runRouter('https://d3orient.com/tire-calculator.html?lang=de#wheels', '');
assert.deepEqual(rootRoute.visits, []);
assert.equal(rootRoute.listener, undefined);
console.log('PASS Variant redirects and capture-phase switching preserve other query parameters and the hash');

const tempParent = fs.realpathSync(os.tmpdir());
const temp = fs.mkdtempSync(path.join(tempParent, 'autohub-i18n-'));
const generator = 'scripts/i18n/generate-language-pages.mjs';
const dependencies = [
  generator, 'scripts/i18n/render-language-page.mjs', 'scripts/i18n/localization-runtime.mjs', 'scripts/site-sitemaps.mjs',
  'scripts/site/seo-head.mjs',
  'data/i18n/pages.config.json', pcdManifestPath, engineManifestPath, 'assets/js/pcd-security.js',
  'assets/js/pcd-search.js', 'assets/js/site-shell.js', 'data/tires/rim-width-ranges.js',
  ...htmlFiles(root).filter((file) => !file.includes('/') || file.startsWith('dtc/'))
];
const outputs = [...sources, ...pages.keys(), manifestPath, 'sitemap.xml', ...sitemapChildren];
const run = (...args) => execFileSync(process.execPath, [generator, ...args], { cwd: temp, encoding: 'utf8' });
try {
  for (const file of dependencies) {
    const target = path.join(temp, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, file), target);
  }
  const originalHeads = new Map([...sources].map((file) => {
    const target = path.join(temp, file);
    const original = withoutAlternates(fs.readFileSync(target, 'utf8'));
    fs.writeFileSync(target, original);
    return [file, Buffer.from(headHtml(original))];
  }));
  for (let count = 0; count < 2; count += 1) {
    assert.match(run(), /9 variants/);
    for (const file of outputs) assert.deepEqual(fs.readFileSync(path.join(temp, file)), fs.readFileSync(path.join(root, file)), file);
    for (const [file, before] of originalHeads) {
      const after = headHtml(withoutAlternates(fs.readFileSync(path.join(temp, file), 'utf8')));
      assert.deepEqual(Buffer.from(after), before, `root head differs for ${file}`);
    }
  }
  assert.match(run('--check'), /9 variants/);
  fs.appendFileSync(path.join(temp, 'es/index.html'), '\n');
  const stale = spawnSync(process.execPath, [generator, '--check'], { cwd: temp, encoding: 'utf8' });
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /es\/index\.html/);
  const bad = path.join(temp, home.source);
  fs.writeFileSync(bad, homeHtml.replace(/(fr: \{\s*)pageTitle: '[^']+',/, '$1'));
  const gate = spawnSync(process.execPath, [generator], { cwd: temp, encoding: 'utf8' });
  assert.equal(gate.status, 1);
  assert.match(gate.stderr, /index\.html: fr missing keys \[pageTitle\]/);
} finally {
  const cleanup = fs.realpathSync(temp);
  assert.equal(path.dirname(cleanup), tempParent);
  assert.match(path.basename(cleanup), /^autohub-i18n-/);
  fs.rmSync(cleanup, { recursive: true, force: true });
}
console.log('PASS Root heads are byte-identical outside hreflang; generation is deterministic and --check rejects drift');
