import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { isRedirectPage, isUtilityPage, sitemapChildren as childSitemaps } from './site-sitemaps.mjs';
import { readSourceData } from './engines/lib.mjs';
import { readEngineUrlRegistry, validateEngineUrlRegistry } from './engines/engine-url-registry.mjs';
import { migrationsPath, validateSlugMigrations } from './pcd/slug-migrations.mjs';
import { planReferencePublication } from './dtc/generate-reference-pages.mjs';
import { decodeHtml, hreflangLinks, localizedNodes, readPageDictionary } from './i18n/render-language-page.mjs';
import { crawlableLinks, homepageBrowsePages, internalLinks, managedBlock, patternCategory } from './site/link-graph.mjs';
import { assertPublishedHead, isPreviewPng, previewImages, readHead } from './site/seo-head.mjs';

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptsDirectory, '..');
const calculatorParams = ['w1', 'p1', 'd1', 'j1', 'et1', 'w2', 'p2', 'd2', 'j2', 'et2'];
const calculatorPrefillParams = [...calculatorParams, 'sp', 'unit'];
const supportedLanguages = ['en', 'es', 'fr', 'de'];

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

function objectLiteral(content, startPattern, endPattern, label) {
  const match = content.match(new RegExp(`${startPattern}([\\s\\S]*?)${endPattern}`));
  check(match, `${label} literal not found`);
  return vm.runInNewContext(`(${match[1]})`);
}

function translationsFrom(content, label) {
  return objectLiteral(content, 'const translations = ', ';\\s*(?:const|let) ', `${label} translations`);
}

function assertTranslationParity(translations, label) {
  check(JSON.stringify(Object.keys(translations)) === JSON.stringify(supportedLanguages), `${label} languages must be EN/ES/FR/DE in order`);
  const reference = Object.keys(translations.en).sort();
  for (const language of supportedLanguages) {
    const keys = Object.keys(translations[language]).sort();
    check(JSON.stringify(keys) === JSON.stringify(reference), `${label} ${language} translation keys differ from EN`);
  }
  return reference.length;
}

const indexPath = path.join(root, 'index.html');
const tirePath = path.join(root, 'tire-calculator.html');
check(fs.existsSync(indexPath), 'index.html is missing');
check(fs.existsSync(tirePath), 'tire-calculator.html is missing');
console.log('PASS required homepage and tire calculator files exist');

const indexHtml = read('index.html');
const tireHtml = read('tire-calculator.html');
const pcdHtml = read('pcd.html');
const b5202Html = read('engines/volvo-b5202.html');
const enginesHtml = read('engines.html');

const idsMatch = tireHtml.match(/const ids = (\[[^;]+\]);/);
check(idsMatch, 'Calculator ids array not found');
const ids = vm.runInNewContext(idsMatch[1]);
check(JSON.stringify(ids) === JSON.stringify(calculatorParams), 'Calculator ids array changed');

const defaults = objectLiteral(tireHtml, 'const defaults = ', ';\\s*let lang', 'Calculator defaults');
check(JSON.stringify(Object.keys(defaults)) === JSON.stringify(calculatorParams), 'Calculator defaults keys changed');
for (const parameter of [...calculatorParams, 'lang']) {
  check(tireHtml.includes(`'${parameter}'`) || tireHtml.includes(`"${parameter}"`), `Calculator parameter ${parameter} is missing`);
}
check(tireHtml.includes("params.get('lang')"), 'Calculator no longer reads lang');
check(tireHtml.includes("params.set('lang', lang)"), 'Calculator no longer writes lang');
console.log('PASS calculator URL parameter contract is intact');

const criticalIds = [
  ...calculatorParams,
  'summary1', 'summary2', 'sideViewSvg', 'positionViewSvg', 'visualVerdict',
  'status', 'clearanceMetric', 'speedMetric', 'actualSpeedMetric', 'resultRows', 'shareButton'
];
for (const id of criticalIds) {
  check(new RegExp(`\\bid="${id}"`).test(tireHtml), `Critical calculator DOM id ${id} is missing`);
}
console.log(`PASS ${criticalIds.length} critical calculator DOM ids are intact`);

const tireTranslations = translationsFrom(tireHtml, 'Calculator');
const homeTranslations = translationsFrom(indexHtml, 'Homepage');
const pcdTranslations = translationsFrom(pcdHtml, 'PCD database');
const b5202Translations = translationsFrom(b5202Html, 'B5202 guide');
const tireTranslationCount = assertTranslationParity(tireTranslations, 'Calculator');
const homeTranslationCount = assertTranslationParity(homeTranslations, 'Homepage');
const pcdTranslationCount = assertTranslationParity(pcdTranslations, 'PCD database');
const b5202TranslationCount = assertTranslationParity(b5202Translations, 'B5202 guide');
const b5202PageScript = b5202Html.match(/<script>\s*(const translations = [\s\S]*?)<\/script>/);
check(b5202PageScript, 'B5202 localization script is missing');
new vm.Script(b5202PageScript[1]);
for (const match of b5202Html.matchAll(/data-i18n="([^"]+)"/g)) {
  check(Object.hasOwn(b5202Translations.en, match[1]), `B5202 translation key ${match[1]} is missing`);
}
console.log(`PASS calculator translations match across four languages (${tireTranslationCount} keys)`);
console.log(`PASS homepage translations match across four languages (${homeTranslationCount} keys)`);
console.log(`PASS PCD translations match across four languages (${pcdTranslationCount} keys)`);
console.log(`PASS B5202 guide translations match across four languages (${b5202TranslationCount} keys)`);

const requiredB5202Sections = ['overview', 'specifications', 'applications', 'maintenance', 'oil', 'diagnostics', 'problems', 'reliability', 'tuning', 'sources'];
for (const section of requiredB5202Sections) {
  check(b5202Html.includes(`id="${section}"`), `B5202 guide section ${section} is missing`);
}
check(b5202Html.includes('https://d3orient.com/engines/volvo-b5202.html'), 'B5202 canonical URL is missing');
check(b5202Html.includes('93 kW / 126 hp') && b5202Html.includes('170 Nm'), 'B5202 verified performance is missing');
check(b5202Html.includes('https://www.volvoclub.org.uk/tech/S70Specifications1997.pdf'), 'B5202 manufacturer source link is missing');
check(b5202Html.includes('../oil-guide.html?engine=volvo-s70-b5202s'), 'B5202 oil record link is missing');
check(enginesHtml.includes("'volvo-b5202s': 'engines/volvo-b5202.html'"), 'Engine search does not route B5202S to its full guide');
console.log(`PASS B5202 guide SEO, verified data and ${requiredB5202Sections.length} required sections`);

const homepageScriptMatch = indexHtml.match(/<script>\s*(const translations = [\s\S]*?)<\/script>\s*<\/body>/);
check(homepageScriptMatch, 'Homepage localization script is missing');
const portalHeadingTerms = {
  en: [/calculators/i, /fitment/i, /databases/i],
  es: [/calculadoras/i, /compatibilidad/i, /bases técnicas/i],
  fr: [/calculateurs/i, /compatibilité/i, /bases techniques/i],
  de: [/rechner/i, /passungsdaten/i, /datenbanken/i]
};
for (const language of supportedLanguages) {
  const nodes = ['heroTitle', 'trustLead'].map((key) => ({ dataset: { i18n: key }, textContent: '' }));
  const buttons = supportedLanguages.map((value) => ({
    dataset: { lang: value },
    addEventListener() {},
    classList: { toggle() {} }
  }));
  const meta = { content: '', setAttribute(name, value) { if (name === 'content') this.content = value; } };
  const documentMock = {
    documentElement: { lang: '' },
    title: '',
    querySelector(selector) { return selector === 'meta[name="description"]' ? meta : null; },
    querySelectorAll(selector) {
      if (selector === '[data-i18n]') return nodes;
      if (selector === '[data-lang]') return buttons;
      return [];
    }
  };
  vm.runInNewContext(homepageScriptMatch[1], {
    document: documentMock,
    window: {
      location: { href: `https://example.test/autohub/index.html?lang=${language}` },
      history: { replaceState() {} }
    },
    URL
  });
  check(documentMock.documentElement.lang === language, `Homepage did not apply ?lang=${language}`);
  const { pageTitle, metaDescription, heroTitle } = homeTranslations[language];
  check(documentMock.title === pageTitle, `Homepage title did not translate for ${language}`);
  check(meta.content === metaDescription, `Homepage meta description did not translate for ${language}`);
  check(metaDescription.length >= 80 && metaDescription.length <= 160, `Homepage description length is out of range for ${language}`);
  check(pageTitle.length <= 60, `Homepage title is too long for ${language}`);
  check(heroTitle.trim() && !/^d3\s*orient$/i.test(heroTitle.trim()), `Homepage H1 is empty or brand-only for ${language}`);
  check(portalHeadingTerms[language].every((term) => term.test(heroTitle)), `Homepage H1 is missing a portal category for ${language}`);
  const file = language === 'en' ? 'index.html' : `${language}/index.html`;
  const html = read(file);
  const { title, description } = readHead(html);
  const heading = html.match(/<h1\b[^>]*\bdata-i18n="heroTitle"[^>]*>([^<]*)<\/h1>/i);
  check(title === pageTitle && description === metaDescription, `${file} has stale homepage metadata`);
  check(heading && decodeHtml(heading[1]) === heroTitle, `${file} has a missing or stale homepage H1`);
  for (const node of nodes) {
    check(node.textContent === homeTranslations[language][node.dataset.i18n], `Homepage ${node.dataset.i18n} did not translate for ${language}`);
  }
}
console.log('PASS homepage renders EN/ES/FR/DE from the lang query parameter');

class MockClassList {
  constructor(initial = []) { this.values = new Set(initial); }
  add(value) { this.values.add(value); }
  remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const enabled = force === undefined ? !this.values.has(value) : Boolean(force);
    if (enabled) this.values.add(value); else this.values.delete(value);
    return enabled;
  }
}

function mockElement({ href = '', dataset = {}, classes = [] } = {}) {
  const attributes = new Map(href ? [['href', href]] : []);
  const listeners = new Map();
  return {
    dataset,
    textContent: '',
    classList: new MockClassList(classes),
    focused: false,
    addEventListener(type, listener) { listeners.set(type, listener); },
    dispatch(type, event = {}) { listeners.get(type)?.(event); },
    getAttribute(name) { return attributes.get(name) || null; },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    hasAttribute(name) { return attributes.has(name); },
    focus() { this.focused = true; }
  };
}

const internalLink = mockElement({ href: 'guides.html?topic=wheels#steps' });
const tireLink = mockElement({ href: 'tire-calculator.html' });
const englishOnlyLink = mockElement({ href: 'pcd/bmw/e46.html' });
englishOnlyLink.setAttribute('data-no-lang', '');
const mailLink = mockElement({ href: 'mailto:contact@d3orient.com' });
const externalLink = mockElement({ href: 'https://example.org/tool.html' });
const anchorLink = mockElement({ href: '#tools' });
const shellAnchors = [internalLink, tireLink, englishOnlyLink, mailLink, externalLink, anchorLink];
const languageButtons = supportedLanguages.map((language) => mockElement({ dataset: { lang: language }, classes: language === 'en' ? ['selected'] : [] }));
const shellLabel = mockElement({ dataset: { shellI18n: 'navHome' } });
const menu = mockElement();
menu.querySelectorAll = (selector) => selector === 'a' ? shellAnchors : [];
const toggle = mockElement();
const documentListeners = new Map();
const documentMock = {
  documentElement: { classList: new MockClassList() },
  body: { dataset: {} },
  getElementById(id) { return id === 'site-menu' ? menu : null; },
  querySelector(selector) { return selector === '.site-menu-toggle' ? toggle : null; },
  querySelectorAll(selector) {
    if (selector === '[data-shell-i18n]') return [shellLabel];
    if (selector === '[data-lang]') return languageButtons;
    if (selector === 'a[href]') return shellAnchors;
    return [];
  },
  addEventListener(type, listener) { documentListeners.set(type, listener); }
};
const shellWindow = { location: new URL('https://example.test/autohub/index.html?lang=de') };
vm.runInNewContext(read('assets/js/site-shell.js'), { document: documentMock, window: shellWindow, URL, URLSearchParams });
check(documentMock.documentElement.classList.contains('site-shell-ready'), 'Site shell did not enable enhanced mobile navigation');
check(shellLabel.textContent === 'Startseite', 'Site shell did not translate from the current lang parameter');
check(internalLink.getAttribute('href') === 'guides.html?topic=wheels&lang=de#steps', 'Site shell did not preserve query/hash while adding lang');
check(tireLink.getAttribute('href') === 'tire-calculator.html?lang=de', 'Site shell did not pass lang to a localized internal page');
check(englishOnlyLink.getAttribute('href') === 'pcd/bmw/e46.html', 'Site shell ignored declarative data-no-lang');
check(mailLink.getAttribute('href') === 'mailto:contact@d3orient.com', 'Site shell changed a mailto link');
check(externalLink.getAttribute('href') === 'https://example.org/tool.html', 'Site shell changed an external link');
check(anchorLink.getAttribute('href') === '#tools', 'Site shell changed an anchor link');
toggle.dispatch('click');
check(menu.classList.contains('is-open') && toggle.getAttribute('aria-expanded') === 'true', 'Mobile menu did not open');
internalLink.dispatch('click');
check(!menu.classList.contains('is-open') && toggle.getAttribute('aria-expanded') === 'false', 'Mobile menu did not close after a link');
toggle.dispatch('click');
documentListeners.get('keydown')({ key: 'Escape' });
check(!menu.classList.contains('is-open') && toggle.focused, 'Escape did not close the mobile menu and return focus');
languageButtons.find((button) => button.dataset.lang === 'es').dispatch('click');
check(tireLink.getAttribute('href') === 'tire-calculator.html?lang=es', 'Language switch did not refresh internal links');
console.log('PASS shared shell language propagation and mobile menu interactions');

const enOnlyLabel = mockElement({ dataset: { shellI18n: 'navHome' } });
const preservedCalculatorLink = mockElement({ href: '../../tire-calculator.html?w1=215&p1=65&d1=17' });
preservedCalculatorLink.setAttribute('data-preserve-url-lang', '');
const enOnlyDocument = {
  documentElement: { classList: new MockClassList() },
  body: { dataset: { languageMode: 'en-only' } },
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll(selector) {
    if (selector === '[data-shell-i18n]') return [enOnlyLabel];
    if (selector === 'a[href]') return [preservedCalculatorLink];
    return [];
  },
  addEventListener() {}
};
vm.runInNewContext(read('assets/js/site-shell.js'), {
  document: enOnlyDocument,
  window: { location: new URL('https://example.test/pcd/audi/example.html?lang=de') },
  URL,
  URLSearchParams
});
check(preservedCalculatorLink.getAttribute('href') === '../../tire-calculator.html?w1=215&p1=65&d1=17&lang=de',
  'EN-only card did not preserve the requested calculator language and tire prefill');
check(enOnlyLabel.textContent === 'Home', 'Declarative EN-only page accepted a non-English lang query');
check(!read('assets/js/site-shell.js').includes('(?:bmw|opel|volvo|vw|bolt-pattern)'), 'Site shell still hard-codes PCD directories');
console.log('PASS declarative EN-only page mode overrides lang without path-specific rules');

function checkConsentPrivacy({ url, expectedLanguage, expectedLabel, lang = 'en', languageMode, variants }) {
  const elements = [];
  function createElement(tag) {
    const element = mockElement();
    element.tag = tag;
    element.appendChild = () => {};
    Object.defineProperty(element, 'href', { set(value) { element.setAttribute('href', value); } });
    elements.push(element);
    return element;
  }
  const localeButtons = supportedLanguages.map(language => mockElement({ dataset: { lang: language } }));
  const document = {
    createElement,
    head: { appendChild() {} },
    body: { dataset: { languageMode }, appendChild() {} },
    documentElement: { lang, classList: new MockClassList(), dataset: { langVariants: variants } },
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector === '[data-lang]') return localeButtons;
      if (selector === 'a[href]') return elements.filter(element => element.tag === 'a' && element.hasAttribute('href'));
      if (selector === '[data-shell-i18n]') {
        return elements.filter(element => {
          element.dataset.shellI18n = element.getAttribute('data-shell-i18n');
          return element.dataset.shellI18n;
        });
      }
      return [];
    }
  };
  const location = new URL(url);
  const window = { location, localStorage: { getItem() { return null; } } };
  vm.runInNewContext(read('assets/js/site-shell.js'), { document, window, URL, URLSearchParams });
  const privacy = elements.find(element => element.getAttribute('data-shell-i18n') === 'consentPrivacy');
  check(privacy, 'Consent banner did not initialize on ' + location.hostname);
  const expectedHref = location.origin + '/privacy.html?lang=';
  check(new URL(privacy.getAttribute('href'), location).href === expectedHref + expectedLanguage,
    'Consent privacy link did not resolve to the root policy on ' + location.pathname);
  check(privacy.textContent === expectedLabel, 'Consent privacy label did not match the page language');
  if (!languageMode) {
    localeButtons.find(button => button.dataset.lang === 'es').dispatch('click');
    check(new URL(privacy.getAttribute('href'), location).href === expectedHref + 'es' && privacy.textContent === 'Privacidad',
      'Consent privacy link did not follow the language switch');
  }
}

checkConsentPrivacy({ url: 'https://d3orient.com/pcd/audi/a3-8p.html?lang=de',
  languageMode: 'en-only', expectedLanguage: 'en', expectedLabel: 'Privacy Policy' });
checkConsentPrivacy({ url: 'https://d3orient.com/fr/index.html?lang=de',
  lang: 'fr', variants: 'true', expectedLanguage: 'fr', expectedLabel: 'Confidentialité' });
checkConsentPrivacy({ url: 'https://www.d3orient.com/section/nested/guide.html?lang=de',
  expectedLanguage: 'de', expectedLabel: 'Datenschutz' });
console.log('PASS consent privacy URL on production hosts and deep/localized pages');

const redirectMatch = indexHtml.match(/<script data-compatibility-redirect>([\s\S]*?)<\/script>/);
check(redirectMatch, 'Compatibility redirect script is missing');

function redirectFor(inputUrl) {
  const input = new URL(inputUrl);
  let redirectedTo = '';
  const location = {
    href: input.href,
    search: input.search,
    hash: input.hash,
    replace(value) { redirectedTo = value; }
  };
  vm.runInNewContext(redirectMatch[1], { window: { location }, URL, URLSearchParams });
  return redirectedTo;
}

for (const parameter of calculatorParams) {
  const redirected = redirectFor(`https://example.test/autohub/index.html?${parameter}=205&lang=de#results`);
  check(redirected === `https://example.test/autohub/tire-calculator.html?${parameter}=205&lang=de#results`, `Partial redirect failed for ${parameter}`);
}

const fullQuery = '?w1=195&p1=65&d1=15&j1=6&et1=45&w2=205&p2=55&d2=16&j2=7&et2=45&lang=fr&future=value';
const fullRedirect = redirectFor(`https://example.test/autohub/index.html${fullQuery}#visual`);
check(fullRedirect === `https://example.test/autohub/tire-calculator.html${fullQuery}#visual`, 'Full calculator redirect did not preserve search and hash');
check(redirectFor('https://example.test/autohub/index.html?lang=de') === '', 'Language-only homepage URL must not redirect');
console.log('PASS compatibility redirect handles full and partial legacy calculator URLs');

const htmlFiles = walk(root).filter((file) => file.endsWith('.html'));
const relativeHtmlFiles = htmlFiles.map((file) => path.relative(root, file).replaceAll('\\', '/'));
const utilityPages = new Set(relativeHtmlFiles.filter((file) => isUtilityPage(read(file))));
const redirectPages = new Set(relativeHtmlFiles.filter((file) => isRedirectPage(read(file))));
const contentFiles = relativeHtmlFiles.filter((file) => !utilityPages.has(file) && !redirectPages.has(file));
for (const file of ['404.html', 'assets/og/render.html']) {
  check(utilityPages.has(file), `${file} must be a noindex utility page`);
  const { ld } = readHead(read(file));
  check(ld.length === 0 && !read(file).includes('hreflang='), `${file} must have no JSON-LD or hreflang`);
}
const seoAssets = new Set();
for (const file of previewImages) {
  const asset = path.join(root, file);
  check(fs.existsSync(asset) && isPreviewPng(fs.readFileSync(asset)), `${file} must be a complete 1200×630 PNG`);
  seoAssets.add(file);
}
if (fs.existsSync(path.join(root, 'favicon.svg'))) seoAssets.add('favicon.svg');
const pcdManifest = JSON.parse(read('data/pcd/pages-manifest.json'));
check(pcdManifest.schemaVersion === 1 && Number.isInteger(pcdManifest.batch) && Array.isArray(pcdManifest.pages), 'Invalid PCD manifest');
const migrations = validateSlugMigrations(JSON.parse(read(migrationsPath)), pcdManifest.pages);
const enOnlyPcdPages = new Set(pcdManifest.pages.map((entry) => entry.path));
const manualPcdPages = new Set(pcdManifest.pages.filter((entry) => entry.origin === 'manual').map((entry) => entry.path));
const catalogOnlyPcdPages = new Set(pcdManifest.pages.filter((entry) => entry.catalogOnly).map((entry) => entry.path));
const generatedPages = pcdManifest.pages.filter((entry) => entry.origin === 'generated');
const generatedCount = generatedPages.length;
const engineManifest = JSON.parse(read('data/engines/pages-manifest.json'));
check(engineManifest.schemaVersion === 1 && Number.isInteger(engineManifest.batch) && Array.isArray(engineManifest.pages), 'Invalid engine manifest');
const enginePages = new Set(engineManifest.pages.map((entry) => entry.path));
const generatedEnginePages = engineManifest.pages.filter((entry) => entry.origin === 'generated' && entry.localized === false);
const manualEnginePages = engineManifest.pages.filter((entry) => entry.origin === 'manual' && entry.localized === true);
const engineRegistry = validateEngineUrlRegistry(readEngineUrlRegistry(), manualEnginePages);
const engineRedirects = [...engineRegistry.redirects.values()];
check(engineRegistry.pages.size === generatedEnginePages.length
  && generatedEnginePages.every(({ path, recordId }) => engineRegistry.pages.get(recordId)?.path === path),
  'Generated engine manifest differs from the engine URL registry');
const expectedRedirects = [...migrations, ...engineRedirects];
check(JSON.stringify([...redirectPages].sort()) === JSON.stringify(expectedRedirects.map(({ from }) => from).sort()),
  'Redirect pages differ from the PCD and engine URL registries');
check(enginePages.size === engineManifest.pages.length && generatedEnginePages.length + manualEnginePages.length === enginePages.size, 'Invalid engine manifest paths or page tiers');
check(manualEnginePages.some((entry) => entry.path === 'engines/volvo-b5202.html' && entry.recordId === 'volvo-b5202s'), 'B5202S guide missing from the engine manifest');
const dtcPublication = planReferencePublication();
const dtcReferencePages = dtcPublication.pages.map(({ path }) => path);
check(dtcPublication.stale.size === 0, `DTC publication differs from the editorial records: ${[...dtcPublication.stale.keys()].join(', ')}`);
check(dtcReferencePages.every(file => contentFiles.includes(file)), 'A published DTC article is missing or is not indexable');
console.log(`PASS ${dtcReferencePages.length} published DTC articles, Diagnostic Guide links and core sitemap match their editorial records`);
const enOnlyPages = new Set([...enOnlyPcdPages, ...generatedEnginePages.map((entry) => entry.path), ...dtcReferencePages]);
const languageManifest = JSON.parse(read('data/i18n/pages-manifest.json'));
check(languageManifest.schemaVersion === 1 && Number.isInteger(languageManifest.batch) && Array.isArray(languageManifest.pages), 'Invalid language manifest');
const languagePages = new Set(languageManifest.pages.map(({ path }) => path));
check(languagePages.size === languageManifest.pages.length, 'Language manifest contains duplicate paths');
const expectedContentCount = 14 + manualPcdPages.size + generatedCount + generatedEnginePages.length + languagePages.size
  + dtcReferencePages.length;
check(contentFiles.length === expectedContentCount, `Expected ${expectedContentCount} content pages, found ${contentFiles.length}`);
check(enOnlyPcdPages.size === pcdManifest.pages.length, 'PCD manifest contains duplicate paths');
check(manualPcdPages.size + generatedCount === pcdManifest.pages.length, 'PCD manifest contains an unknown page origin');
for (const file of enOnlyPcdPages) {
  check(file.startsWith('pcd/') && relativeHtmlFiles.includes(file), `PCD manifest path does not exist: ${file}`);
  check(!utilityPages.has(file), `PCD manifest path is a utility page: ${file}`);
}
for (const file of relativeHtmlFiles.filter((file) => file.startsWith('pcd/') && !redirectPages.has(file))) {
  check(enOnlyPcdPages.has(file), `PCD page is missing from the manifest: ${file}`);
}
for (const file of enginePages) {
  check(file.startsWith('engines/') && contentFiles.includes(file), `Engine manifest path is missing or is a utility page: ${file}`);
}
for (const file of relativeHtmlFiles.filter((file) => file.startsWith('engines/') && !redirectPages.has(file))) {
  check(enginePages.has(file), `Engine page is missing from the manifest: ${file}`);
}
const publicOrigin = 'https://d3orient.com';

function expectedCanonical(relativeFile) {
  return relativeFile === 'index.html' ? `${publicOrigin}/` : `${publicOrigin}/${relativeFile}`;
}

for (const { from, to } of expectedRedirects) {
  const html = read(from);
  const canonical = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  const refresh = [...html.matchAll(/<meta http-equiv="refresh" content="0;\s*url=([^"]+)">/g)];
  const fallback = [...html.matchAll(/<a href="([^"]+)">[^<]+<\/a>/g)];
  const expected = expectedCanonical(to);
  const resolve = (href) => new URL(decodeHtml(href), expectedCanonical(from)).href;
  check(contentFiles.includes(to) && !utilityPages.has(from), `${from} must point to content and must not be noindex`);
  check(html.includes(`<body data-redirect-to="${to}">`), `${from} has an incorrect redirect marker`);
  check(canonical.length === 1 && canonical[0][1] === expected, `${from} has an incorrect redirect canonical`);
  check(refresh.length === 1 && resolve(refresh[0][1]) === expected, `${from} has an incorrect instant refresh`);
  check(fallback.length === 1 && resolve(fallback[0][1]) === expected, `${from} has an incorrect fallback link`);
  check(!/<script\b|site-header|hreflang=/i.test(html), `${from} must be a static stub`);
}
console.log(`PASS ${migrations.length} PCD stubs point directly to their canonical content pages`);
console.log(`PASS ${engineRegistry.pages.size} engine URLs are registered and ${engineRedirects.length} engine stubs point directly to content`);

for (const relativeFile of enOnlyPages) {
  check(read(relativeFile).includes('<body data-language-mode="en-only">'), `${relativeFile} is missing declarative EN-only mode`);
}
for (const { path: relativeFile, recordId, verificationStatus } of generatedEnginePages) {
  const html = read(relativeFile);
  check(typeof recordId === 'string' && html.includes(`data-engine-record="${recordId}"`), `${relativeFile} is missing its engine record marker`);
  check(verificationStatus === 'verified' && html.includes('<span class="badge verified">Verified</span>'), `${relativeFile} is missing its verification status`);
  check(/<a href="https:\/\/[^"]+" rel="nofollow noopener">/.test(html), `${relativeFile} is missing a source link`);
  check(/<section[^>]*id="applications"[\s\S]*?<tbody>\s*<tr>\s*<td>[^<]+/.test(html), `${relativeFile} is missing recorded applications`);
  check(!/<h[12][^>]*>\s*<\/h[12]>|<h2[^>]*>[^<]+<\/h2>\s*<\/section>/.test(html), `${relativeFile} contains an empty heading or section`);
}
for (const { path: relativeFile, recordId, verificationStatus } of generatedPages) {
  const html = read(relativeFile);
  check(typeof recordId === 'string' && html.includes(`data-pcd-record="${recordId}"`), `${relativeFile} is missing its record marker`);
  check(['verified', 'corroborated'].includes(verificationStatus) && html.includes(`class="badge ${verificationStatus}"`), `${relativeFile} is missing its verification status`);
  check(/<a href="https:\/\/[^"]+" rel="nofollow noopener">/.test(html), `${relativeFile} is missing a source link`);
}
for (const sourceFile of ['pcd.html', 'tire-calculator.html']) {
  const source = read(sourceFile);
  for (const target of enOnlyPcdPages) {
    const link = source.match(new RegExp(`<a[^>]*href="${target.replaceAll('.', '\\.')}"[^>]*>`));
    if (link || (manualPcdPages.has(target) && (sourceFile === 'pcd.html' || !catalogOnlyPcdPages.has(target)))) {
      check(link?.[0].includes('data-no-lang'), `${sourceFile} does not declare ${target} as EN-only`);
    }
  }
}

const activePages = new Map([
  ['index.html', 'index.html'],
  ['tire-calculator.html', 'tire-calculator.html'],
  ['pcd.html', 'pcd.html'],
  ['fuel.html', 'fuel.html'],
  ['diagnostics.html', 'diagnostics.html'],
  ['engines.html', 'engines.html'],
  ['engines/volvo-b5202.html', '../engines.html'],
  ['oil-guide.html', 'oil-guide.html'],
  ['guides.html', 'guides.html'],
  ...[...enOnlyPcdPages].map((file) => [file, path.posix.relative(path.posix.dirname(file), 'pcd.html')]),
  ...generatedEnginePages.map(({ path }) => [path, '../engines.html'])
]);

const alternateLinks = (html) => {
  const blocks = [...html.matchAll(/<!-- hreflang:start -->([\s\S]*?)<!-- hreflang:end -->/g)];
  check(blocks.length === 1, 'Expected exactly one hreflang block');
  return [...blocks[0][1].matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
    .map(([, language, url]) => [language, url]);
};
for (const { path: file, source, lang, origin } of languageManifest.pages) {
  check(origin === 'generated' && ['es', 'fr', 'de'].includes(lang) && file === `${lang}/${source}`
    && contentFiles.includes(file) && contentFiles.includes(source), `Invalid language manifest entry: ${file}`);
  const sourceHtml = read(source);
  const html = read(file);
  check(html.includes(`<html lang="${lang}" data-lang-variants=`), `${file} has the wrong language`);
  const expectedAlternates = JSON.stringify(hreflangLinks(source));
  check(JSON.stringify(alternateLinks(sourceHtml)) === expectedAlternates, `${source} hreflang cluster differs`);
  check(JSON.stringify(alternateLinks(html)) === expectedAlternates, `${file} hreflang cluster differs`);
  const dictionary = readPageDictionary(sourceHtml)[lang];
  for (const { binding, key, text, hasChildren } of localizedNodes(html)) {
    if (binding === 'data-i18n') {
      check(!hasChildren && decodeHtml(text) === dictionary[key], `${file} has stale translated text for ${key}`);
    }
  }
  for (const target of enOnlyPages) {
    const links = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/g)]
      .filter(([, href]) => href.replace(/^\.\.\//, '').split(/[?#]/)[0] === target);
    for (const [link] of links) check(/\bdata-no-lang\b/.test(link), `${file} does not declare ${target} as EN-only`);
  }
  const active = activePages.get(source);
  if (active) activePages.set(file, languagePages.has(`${lang}/${active}`) ? active : `../${active}`);
}

const expectedMenuFiles = ['index.html', 'tire-calculator.html', 'pcd.html', 'fuel.html', 'diagnostics.html', 'engines.html', 'oil-guide.html', 'guides.html'];
const facebookLink = /<a class="site-facebook-link" href="https:\/\/www\.facebook\.com\/d3orient\/" target="_blank" rel="noopener noreferrer"><img src="([^"]+)" width="16" height="16" alt=""><span data-shell-i18n="followFacebook">([^<]+)<\/span><\/a>/g;
const facebookLabels = {
  en: 'Follow us on Facebook',
  es: 'Síguenos en Facebook',
  fr: 'Suivez-nous sur Facebook',
  de: 'Folgen Sie uns auf Facebook'
};
const youtubeLink = /<a class="site-youtube-link" href="https:\/\/www\.youtube\.com\/@D3Orient" target="_blank" rel="noopener noreferrer"><img src="([^"]+)" width="16" height="16" alt=""><span data-shell-i18n="followYouTube">([^<]+)<\/span><\/a>/g;
const youtubeLabels = {
  en: 'Follow us on YouTube',
  es: 'Síguenos en YouTube',
  fr: 'Suivez-nous sur YouTube',
  de: 'Folgen Sie uns auf YouTube'
};

function checkSocialLinks(markup, relativeFile, lang) {
  for (const [platform, link, labels] of [
    ['facebook', facebookLink, facebookLabels], ['youtube', youtubeLink, youtubeLabels]
  ]) {
    const matches = [...markup.matchAll(link)];
    check(matches.length === 1, `${relativeFile} must have one ${platform} link in its social links`);
    const [, icon, label] = matches[0];
    check(new URL(icon, `https://d3orient.com/${relativeFile}`).href === `https://d3orient.com/assets/icons/${platform}.svg`,
      `${relativeFile} has an incorrect ${platform} icon path`);
    check(label === labels[lang], `${relativeFile} has an incorrect ${platform} label`);
  }
}

const brokenLinks = [];
for (const absoluteFile of htmlFiles) {
  const relativeFile = path.relative(root, absoluteFile).replaceAll('\\', '/');
  const content = fs.readFileSync(absoluteFile, 'utf8');
  check(!content.includes('href="/autohub/'), `${relativeFile} still contains a hard-coded /autohub/ navigation link`);
  check(!content.toLowerCase().includes('autocore.team@gmail.com'), `${relativeFile} contains the retired public contact address`);
  const footer = content.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
  if (footer) {
    const lang = relativeFile.match(/^(es|fr|de)\//)?.[1] ?? 'en';
    checkSocialLinks(footer, relativeFile, lang);
  }

  if (!utilityPages.has(relativeFile) && !redirectPages.has(relativeFile)) {
    check(content.includes('class="site-header"'), `${relativeFile} is missing the shared header`);
    check(content.includes('class="site-footer"'), `${relativeFile} is missing the shared footer`);
    check(content.includes('site-menu-toggle'), `${relativeFile} is missing the mobile menu toggle`);

    const canonicalMatches = [...content.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"\s*\/?\s*>/gi)];
    check(canonicalMatches.length === 1, `${relativeFile} must have exactly one canonical URL`);
    check(canonicalMatches[0][1] === expectedCanonical(relativeFile), `${relativeFile} canonical URL differs: ${canonicalMatches[0][1]}`);
    check(!canonicalMatches[0][1].includes('?lang='), `${relativeFile} canonical URL contains a lang query`);
    assertPublishedHead(content, relativeFile, (asset) => seoAssets.has(asset));

    const primaryNavMatch = content.match(/<nav class="site-primary-nav"[\s\S]*?<\/nav>/i);
    check(primaryNavMatch, `${relativeFile} is missing the primary navigation`);
    const menuFiles = [...primaryNavMatch[0].matchAll(/href="([^"]+)"/g)].map((match) => path.posix.basename(match[1].split(/[?#]/)[0]));
    check(JSON.stringify(menuFiles) === JSON.stringify(expectedMenuFiles), `${relativeFile} primary navigation order differs`);

    const languageButtonCount = (content.match(/data-lang="(?:en|es|fr|de)"/g) || []).length;
    check(languageButtonCount === (enOnlyPages.has(relativeFile) ? 0 : 4), `${relativeFile} has an unexpected language switcher`);

    const expectedActiveHref = activePages.get(relativeFile);
    if (expectedActiveHref) {
      check(new RegExp(`<a href="${expectedActiveHref.replaceAll('.', '\\.')}"[^>]*(?:class="active"[^>]*aria-current="page"|aria-current="page"[^>]*class="active")`).test(primaryNavMatch[0]), `${relativeFile} has no correct active primary navigation item`);
    } else {
      check(!/aria-current="page"/.test(primaryNavMatch[0]), `${relativeFile} marks an unrelated primary navigation item active`);
    }
  }

  check(!/href="[^"]*index\.html\?[^"#]*(?:w1|p1|d1|j1|et1|w2|p2|d2|j2|et2)=/i.test(content), `${relativeFile} links old calculator parameters to index.html`);
  check(!/["'](?:\.\.\/)*index\.html["']\s*,\s*["']toolTire["']/.test(content), `${relativeFile} still maps a tire tool to index.html`);

  for (const match of content.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].replaceAll('&amp;', '&');
    const anchorText = match[2].replace(/<[^>]+>/g, ' ');
    if (/tire|reifen|neum|pneu/i.test(`${match[0]} ${anchorText}`)) {
      check(!/(?:^|\/)index\.html(?:[?#]|$)/.test(href), `${relativeFile} has a tire link pointing to index.html: ${href}`);
    }
  }

  for (const { target } of crawlableLinks(content, relativeFile)) {
    check(!redirectPages.has(target), `${relativeFile} links to redirect stub ${target}`);
  }
  for (const match of content.matchAll(/\b(?:href|src)="([^"]+)"/gi)) {
    const raw = match[1].replaceAll('&amp;', '&');
    if (!raw || raw.includes('${') || raw.startsWith('#') || /^(?:https?:|mailto:|tel:|javascript:|data:)/i.test(raw)) continue;
    const pathPart = raw.split(/[?#]/)[0];
    if (!pathPart) continue;
    const resolved = pathPart.startsWith('/') ? path.resolve(root, pathPart.slice(1)) : path.resolve(path.dirname(absoluteFile), pathPart);
    if (!fs.existsSync(resolved)) brokenLinks.push(`${relativeFile}: ${raw}`);
  }
}
check(brokenLinks.length === 0, `Broken internal links:\n${brokenLinks.join('\n')}`);
console.log(`PASS shared navigation, footer and internal links across ${htmlFiles.length} HTML pages`);

const published = new Map(contentFiles.map((file) => [file, read(file)]));
const pcdRecords = JSON.parse(read('data/pcd/source/vehicles.json')).records;
const engineRecords = readSourceData().records;
const verifiedEngineCount = engineRecords.filter(({ verification }) => verification.status === 'verified').length;
function assertHomepageLowerBound(copy, pattern, minimum, actual) {
  const claim = copy.match(pattern);
  check(claim, `Missing homepage count in "${copy}"`);
  const declared = Number(claim[1].replaceAll(',', ''));
  check(declared >= minimum && actual >= declared, `Homepage claims ${declared}+ but has ${actual} records (minimum ${minimum})`);
}
assertHomepageLowerBound(homeTranslations.en.metaDescription, /([\d,]+)\+ vehicles\b/, 3000, pcdRecords.length);
assertHomepageLowerBound(homeTranslations.en.insideLead, /([\d,]+)\+ vehicle records\b/, 3000, pcdRecords.length);
for (const copy of [homeTranslations.en.metaDescription, homeTranslations.en.insideLead]) {
  assertHomepageLowerBound(copy, /([\d,]+)\+ verified engines\b/, 1600, verifiedEngineCount);
}
const expectedBrowse = homepageBrowsePages(pcdManifest.pages, engineManifest.pages, {
  pcdRecords, engineRecords,
  pcdMakerPriority: JSON.parse(read('data/pcd/pages.config.json')).makerPriority,
  engineMakerPriority: JSON.parse(read('data/engines/pages.config.json')).makerPriority
});
check(expectedBrowse.length === 19, 'Homepage browse selection must contain 19 pages');
for (const language of supportedLanguages) {
  const file = language === 'en' ? 'index.html' : `${language}/index.html`;
  const block = managedBlock(published.get(file), 'browse', file);
  check(block !== null, `${file} must have a managed browse block`);
  const links = crawlableLinks(block, file);
  check(JSON.stringify(links.map(({ target }) => target)) === JSON.stringify(expectedBrowse.map(({ path }) => path)),
    `${file} browse links differ from the manifest selection`);
  for (const { target, noLang, fragment } of links) {
    check(published.has(target) && !fragment && noLang === enOnlyPages.has(target), `${file} has an invalid browse link to ${target}`);
  }
}
console.log(`PASS Homepage claims fit ${pcdRecords.length} vehicle records and ${verifiedEngineCount} verified engines, with 19 browse links per language`);
const indegree = new Map([...generatedPages, ...generatedEnginePages].map(({ path }) => [path, 0]));
const hubIndexes = new Map([
  ['pcd.html', enOnlyPcdPages],
  ['engines.html', enginePages],
  ...languageManifest.pages.filter(({ source }) => source === 'pcd.html').map(({ path }) => [path, enOnlyPcdPages])
]);
const linkRelOffenders = [];
for (const [file, html] of published) {
  for (const { url, nofollow } of internalLinks(html, file)) {
    const page = path.posix.basename(url.pathname);
    const params = url.searchParams;
    const prefill = (page === 'tire-calculator.html' && calculatorPrefillParams.some((key) => params.has(key)))
      || (page === 'contact.html' && (params.has('topic') || params.has('engine')));
    const destination = `${file}: ${url.pathname}${url.search}${url.hash}`;
    if (prefill && !nofollow) linkRelOffenders.push(`${destination} lacks nofollow`);
    if (!url.search && nofollow) linkRelOffenders.push(`${destination} must be followable`);
  }
  const links = crawlableLinks(html, file);
  for (const target of new Set(links.map((link) => link.target))) {
    if (target !== file && indegree.has(target)) indegree.set(target, indegree.get(target) + 1);
  }
  if (!enOnlyPages.has(file)) {
    for (const { target, noLang } of links) {
      if (enOnlyPages.has(target)) check(noLang, `${file} does not declare ${target} as EN-only`);
    }
  }
  for (const kind of ['index', 'related']) {
    const block = managedBlock(html, kind, file);
    const owners = kind === 'index' ? hubIndexes.has(file) : enOnlyPcdPages.has(file) || enginePages.has(file);
    check((block !== null) === owners, `${file} has unexpected ${kind} link block ownership`);
    if (block === null) continue;

    const blockLinks = crawlableLinks(block, file);
    const targets = blockLinks.map(({ target }) => target);
    check(new Set(targets).size === targets.length, `${file} has duplicate ${kind} links`);
    for (const { target, fragment } of blockLinks) {
      check(target !== file && published.has(target), `${file} has an invalid ${kind} link to ${target}`);
      if (fragment) check(published.get(target).includes(`id="${fragment}"`), `${file} links to missing anchor ${target}#${fragment}`);
    }
    if (kind === 'index') {
      const expected = [...hubIndexes.get(file)].sort();
      check(JSON.stringify([...targets].sort()) === JSON.stringify(expected), `${file} index differs from its manifest`);
      check(blockLinks.every(({ noLang }) => noLang), `${file} index has a link without data-no-lang`);
    } else {
      const pcd = enOnlyPcdPages.has(file);
      const allowed = pcd ? enOnlyPcdPages : enginePages;
      const hub = pcd ? 'pcd.html' : 'engines.html';
      check(targets.every((target) => target === hub || allowed.has(target)), `${file} has an out-of-domain related link`);
      check(targets.length <= (patternCategory(file) ? 61 : 16), `${file} has too many related links`);
      if (patternCategory(file)) {
        check(targets.filter((target) => target !== hub).length <= 60, `${file} has too many pattern matches`);
      }
    }
  }
}
check(!linkRelOffenders.length, `Unexpected internal link rel attributes:\n${linkRelOffenders.join('\n')}`);
const orphans = [...indegree].filter(([, count]) => !count).map(([file]) => file);
check(!orphans.length, `Generated pages without crawlable inbound links:\n${orphans.join('\n')}`);
console.log(`PASS Crawlable hub indexes and related blocks cover all ${indegree.size} generated pages`);

const publicEmailMarkup = '<a href="mailto:contact@d3orient.com">contact@d3orient.com</a>';
const contactBox = read('contact.html').match(/<div class="email-box">[\s\S]*?<\/article>/)?.[0];
check(contactBox?.includes(publicEmailMarkup), 'Contact must show the public email');
checkSocialLinks(contactBox, 'contact.html', 'en');
for (const relativeFile of ['contact.html', 'privacy.html']) {
  check(read(relativeFile).includes(publicEmailMarkup), `${relativeFile} does not expose the current public contact address`);
}
console.log('PASS public contact email is current and the retired Gmail address is absent from HTML');

const allProjectFiles = walk(root);
const cname = read('CNAME');
check(/^d3orient\.com\r?\n?$/.test(cname), 'CNAME must contain only d3orient.com');

const robots = read('robots.txt');
check(/^User-agent: \*\r?\nAllow: \/\r?\nSitemap: https:\/\/d3orient\.com\/sitemap\.xml\r?\n?$/.test(robots), 'robots.txt content differs from the public-domain contract');

function xmlLocations(xml, container, item) {
  check(new RegExp(`<${container}(?:\\s[^>]*)?>[\\s\\S]*<\/${container}>\\s*$`).test(xml), `Expected XML ${container} root`);
  const entries = [...xml.matchAll(new RegExp(`<${item}>\\s*<loc>([^<]+)<\/loc>\\s*<\/${item}>`, 'g'))].map((match) => match[1]);
  check(entries.length === [...xml.matchAll(/<loc>/g)].length, `Unexpected <loc> outside a ${item} entry`);
  return entries;
}

const childUrls = xmlLocations(read('sitemap.xml'), 'sitemapindex', 'sitemap');
check(JSON.stringify([...childUrls].sort()) === JSON.stringify(childSitemaps.map((file) => `${publicOrigin}/${file}`).sort()), 'Unexpected sitemap index entries');
const sitemapUrls = childSitemaps.flatMap((file) => {
  const urls = xmlLocations(read(file), 'urlset', 'url');
  const expected = contentFiles.filter((page) => {
    if (file === 'sitemap-pcd.xml') return enOnlyPcdPages.has(page);
    if (file === 'sitemap-engines.xml') return enginePages.has(page);
    if (file === 'sitemap-i18n.xml') return languagePages.has(page);
    return !enOnlyPcdPages.has(page) && !enginePages.has(page) && !languagePages.has(page);
  }).map(expectedCanonical).sort();
  check(JSON.stringify([...urls].sort()) === JSON.stringify(expected), `${file} URLs differ from the expected content canonicals`);
  return urls;
});
const expectedPublicUrls = contentFiles.map(expectedCanonical).sort();
check(sitemapUrls.length === contentFiles.length, `Sitemap must contain ${contentFiles.length} content URLs, found ${sitemapUrls.length}`);
check(sitemapUrls.every((url) => url.startsWith(`${publicOrigin}/`)), 'Sitemap contains a URL outside d3orient.com');
check(sitemapUrls.every((url) => !url.includes('?lang=')), 'Sitemap contains a lang query parameter');
check(JSON.stringify([...sitemapUrls].sort()) === JSON.stringify(expectedPublicUrls), 'Sitemap URLs differ from indexable HTML canonicals');
for (const file of utilityPages) check(!sitemapUrls.includes(expectedCanonical(file)), `${file} appears in a sitemap`);
for (const file of redirectPages) check(!sitemapUrls.includes(expectedCanonical(file)), `${file} appears in a sitemap`);
console.log(`PASS SEO heads, structured data and preview assets across ${contentFiles.length} content pages`);

const oldPublicHost = 'autocore-team.github.io/autohub';
const publicSeoFiles = [
  ...htmlFiles,
  path.join(root, 'sitemap.xml'),
  ...childSitemaps.map((file) => path.join(root, file)),
  path.join(root, 'robots.txt'),
  path.join(root, 'data/engines/source/schema.json'),
  path.join(root, 'README.md')
];
for (const file of publicSeoFiles) {
  check(!fs.readFileSync(file, 'utf8').includes(oldPublicHost), `Old public host remains in ${path.relative(root, file)}`);
}
const localPath = /\.worktree-|file:\/{2}(?=\/{1}|[a-z0-9])|\b[a-z]:[\\/]|https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/\s"']|$)|(?:["'\s>])\/(?:Users|home|tmp|mnt)\//i;
for (const file of [...htmlFiles, ...['sitemap.xml', ...childSitemaps].map(name => path.join(root, name))]) {
  const content = decodeHtml(fs.readFileSync(file, 'utf8')).replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  check(!localPath.test(content), `Local path remains in public HTML or sitemap: ${path.relative(root, file)}`);
}
console.log('PASS public HTML and sitemaps contain no worktree or local filesystem paths');

const deployableFiles = allProjectFiles.filter((file) => {
  const relativeFile = path.relative(root, file).replaceAll('\\', '/');
  return file.endsWith('.html') || (file.endsWith('.js') && !relativeFile.startsWith('scripts/'));
});
for (const file of deployableFiles) {
  check(!fs.readFileSync(file, 'utf8').includes('/autohub/'), `Deployable file contains a hard-coded /autohub/ path: ${path.relative(root, file)}`);
}

const engineSchema = JSON.parse(read('data/engines/source/schema.json'));
check(engineSchema.$id === 'https://d3orient.com/data/engines/source/schema.json', 'Engine schema $id does not use d3orient.com');
check(read('README.md').includes('https://d3orient.com/'), 'README does not identify d3orient.com as the public site');
console.log(`PASS domain launch contract: CNAME, robots, ${sitemapUrls.length} sitemap URLs and canonical URLs`);
console.log(`PASS no old public host or hard-coded /autohub/ path remains in deployable files`);

for (const relativePath of [...htmlFiles.map((file) => path.relative(root, file)), 'README.md']) {
  const content = fs.readFileSync(path.join(root, relativePath), 'utf8');
  check(!/AutoHub|Autohub/.test(content), `Visible legacy brand remains in ${relativePath}`);
}
console.log('PASS visible AutoHub/Autohub branding was removed from user-facing files');

const apiContracts = [
  ['engine-data.js', 'AUTOHUB_ENGINE_DATA'],
  ['data/engines/europe.js', 'AUTOHUB_ENGINE_DATA_REGIONS'],
  ['data/engines/japan.js', 'AUTOHUB_ENGINE_DATA_REGIONS'],
  ['data/engines/korea.js', 'AUTOHUB_ENGINE_DATA_REGIONS'],
  ['data/engines/north-america.js', 'AUTOHUB_ENGINE_DATA_REGIONS'],
  ['data/engines/south-america.js', 'AUTOHUB_ENGINE_DATA_REGIONS'],
  ['diagnostics-data.js', 'AUTOHUB_DIAGNOSTICS_DATA'],
  ['oil-data.js', 'AUTOHUB_OIL_DATA'],
  ['engines.html', 'AUTOHUB_ENGINE_DATA_REGIONS'],
  ['diagnostics.html', 'AUTOHUB_DIAGNOSTICS_DATA'],
  ['oil-guide.html', 'AUTOHUB_OIL_DATA']
];
for (const [relativePath, apiName] of apiContracts) {
  check(read(relativePath).includes(apiName), `${apiName} contract is missing from ${relativePath}`);
}
console.log(`PASS ${apiContracts.length} internal AUTOHUB_* API contracts are intact`);

console.log('Site contract tests passed.');
