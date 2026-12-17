import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { htmlFiles, isUtilityPage, sitemapOutputs } from '../site-sitemaps.mjs';
import { prepareLanguagePage, readShellDictionary, renderLanguagePage, supportedLanguages, variantMarker, withHreflang } from './render-language-page.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const manifestPath = 'data/i18n/pages-manifest.json';

function validateHeadConfig(source, head, languages) {
  if (!head || !['runtime', 'static-key'].includes(head.metaMode)
    || typeof head.descriptionKey !== 'string' || !head.descriptionKey
    || !Number.isSafeInteger(head.minDescriptionChars) || head.minDescriptionChars < 1
    || !Number.isSafeInteger(head.maxDescriptionChars) || head.maxDescriptionChars < head.minDescriptionChars
    || head.trim !== 'sentence-then-word'
    || !head.ogLocale || Object.keys(head.ogLocale).length !== languages.length
    || !languages.every((lang) => /^[a-z]{2}_[A-Z]{2}$/.test(head.ogLocale[lang]) && head.ogLocale[lang].startsWith(lang + '_'))) {
    throw new Error(source + ': invalid head metadata configuration.');
  }
}

function configuration() {
  const config = JSON.parse(read('data/i18n/pages.config.json'));
  if (config.schemaVersion !== 1 || !Number.isSafeInteger(config.batch) || config.batch < 1
    || config.defaultLanguage !== 'en' || !Array.isArray(config.languages)
    || config.languages.join(',') !== supportedLanguages.slice(1).join(',')
    || !Array.isArray(config.pages) || !config.pages.length
    || !config.pages.every((page) => /^[a-z0-9-]+\.html$/.test(page.source)
      && typeof page.titleKey === 'string' && page.titleKey.length)
    || new Set(config.pages.map(({ source }) => source)).size !== config.pages.length) {
    throw new Error('Invalid language page configuration.');
  }
  for (const { source, head } of config.pages) validateHeadConfig(source, head, config.languages);
  return config;
}

function build() {
  const config = configuration();
  const pcdPages = JSON.parse(read('data/pcd/pages-manifest.json')).pages;
  const enginePages = JSON.parse(read('data/engines/pages-manifest.json')).pages;
  const enOnly = new Set([...pcdPages.map((entry) => entry.path), ...enginePages.filter((entry) => !entry.localized).map((entry) => entry.path)]);
  const shell = readShellDictionary(read('assets/js/site-shell.js'));
  const runtimeDependencies = {
    'tire-calculator.html': ['data/tires/rim-width-ranges.js'],
    'pcd.html': ['assets/js/pcd-security.js', 'assets/js/pcd-search.js']
  };
  const sources = new Set(config.pages.map(({ source }) => source));
  const files = htmlFiles(root);
  const pages = [];
  const outputs = new Map();
  const trimmed = [];
  for (const page of config.pages) {
    const { source } = page;
    const original = read(source);
    if (isUtilityPage(original) || enOnly.has(source)) throw new Error(`${source}: source must be indexable and localized.`);
    const withAlternates = withHreflang(original, source);
    outputs.set(source, withAlternates);
    const externalScripts = (runtimeDependencies[source] ?? []).map(read);
    const context = { page, shell, externalScripts, sources, enOnly };
    const prepared = prepareLanguagePage(withAlternates, context);
    for (const [lang, { originalLength, length }] of prepared.localized) {
      if (originalLength !== length) trimmed.push(`${source} (${lang}): trimmed description from ${originalLength} to ${length} characters.`);
    }
    for (const lang of config.languages) {
      try {
        const file = `${lang}/${source}`;
        pages.push({ path: file, source, lang, origin: 'generated' });
        outputs.set(file, renderLanguagePage(withAlternates, lang, context, prepared));
      } catch (error) {
        throw new Error(`${source} (${lang}): ${error.message}`, { cause: error });
      }
    }
  }

  const previous = fs.existsSync(path.join(root, manifestPath)) ? JSON.parse(read(manifestPath)).pages : [];
  const previousPaths = new Set(previous.map((page) => page.path));
  const obsolete = [];
  for (const file of files.filter((file) => config.languages.some((lang) => file.startsWith(`${lang}/`)))) {
    const marked = read(file).startsWith(`<!doctype html>\n${variantMarker}\n`);
    if (!marked) throw new Error(`${file}: refusing to overwrite an unmarked language page.`);
    if (!outputs.has(file)) {
      if (!previousPaths.has(file)) throw new Error(`${file}: generated variant is missing from the manifest.`);
      obsolete.push(file);
    }
  }
  pages.sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path));
  outputs.set(manifestPath, `${JSON.stringify({ schemaVersion: 1, batch: config.batch, pages }, null, 2)}\n`);
  for (const [file, content] of sitemapOutputs(root, files.filter((file) => !obsolete.includes(file)), {
    pcdPages, enginePages, i18nPages: pages
  })) outputs.set(file, content);
  return { outputs, obsolete, config, pages, trimmed };
}

function main() {
  const { outputs, obsolete, config, pages, trimmed } = build();
  for (const message of trimmed) console.log(message);
  const changed = [...outputs].filter(([file, content]) => {
    const target = path.join(root, file);
    return !fs.existsSync(target) || !fs.readFileSync(target).equals(Buffer.from(content));
  });
  if (process.argv.includes('--check')) {
    const stale = [...changed.map(([file]) => file), ...obsolete];
    if (stale.length) throw new Error(`Language pages are stale. Run npm run i18n:generate.\n${stale.join('\n')}`);
  } else {
    for (const [file, content] of changed) {
      const target = path.join(root, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
    for (const file of obsolete) fs.unlinkSync(path.join(root, file));
  }
  console.log(`Language pages: ${config.pages.map(({ source }) => source).join(', ')} passed the translation gate; ${pages.length} variants (${config.languages.join(', ')}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
