import { createRequire } from 'node:module';
import { publicOrigin } from '../site-sitemaps.mjs';

const { escapeHtml } = createRequire(import.meta.url)('../../assets/js/pcd-security.js');
const languages = ['en', 'es', 'fr', 'de'];
export const previewImages = ['default', 'tire-calculator'].map((name) => `assets/og/${name}.png`);
export const seoBlock = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->/g;
export const ldScripts = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi;

export function decodeHtml(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity) => {
    if (entity[0] !== '#') return entities[entity.toLowerCase()];
    const number = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return number <= 0x10ffff ? String.fromCodePoint(number) : whole;
  });
}

function attrs(tag) {
  return new Map([...tag.matchAll(/\s+([^=\s/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map(([, key, a, b, c]) => [key.toLowerCase(), decodeHtml(a ?? b ?? c)]));
}

export function readHead(html) {
  const head = html.match(/<head>[\s\S]*?<\/head>/i)?.[0] ?? '';
  const markup = head.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const links = [...markup.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => attrs(tag));
  const meta = new Map();
  for (const [tag] of markup.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const attributes = attrs(tag);
    const key = attributes.get('property') ?? attributes.get('name');
    if (key) meta.set(key, [...(meta.get(key) ?? []), attributes.get('content')]);
  }
  const title = decodeHtml(markup.match(/<title>([^<]+)<\/title>/i)?.[1] ?? '');
  const canonical = links.find((link) => link.get('rel') === 'canonical')?.get('href');
  return { head, links, meta, title, canonical, description: meta.get('description')?.[0], ld: [...head.matchAll(ldScripts)] };
}

export function isPreviewPng(bytes) {
  if (bytes.length < 45 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR'
    || bytes.readUInt32BE(16) !== 1200 || bytes.readUInt32BE(20) !== 630) return false;
  let hasImage = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const end = offset + length + 12;
    if (end > bytes.length) return false;
    if (type === 'IDAT' && length) hasImage = true;
    if (type === 'IEND') return hasImage && length === 0 && end === bytes.length;
    offset = end;
  }
  return false;
}

export function assertPublishedHead(html, file, hasAsset) {
  const { head, meta, links, ld, title, description, canonical } = readHead(html);
  const check = (condition, message) => {
    if (!condition) throw new Error(`${file}: ${message}.`);
  };
  const required = (key) => {
    const values = meta.get(key) ?? [];
    check(values.length === 1 && values[0]?.trim(), `expected one nonempty ${key}`);
    return values[0];
  };
  check([...head.matchAll(seoBlock)].length === 1 &&
    (head.match(/<!-- seo:(?:start|end) -->/g) ?? []).length === 2, 'expected one managed SEO block');
  for (const [key, values] of meta) {
    if (/^(?:og:|twitter:)/.test(key)) check(values.length === 1, `duplicate ${key}`);
  }
  check(required('theme-color') === '#0f766e', 'incorrect theme color');
  check(required('og:type') === 'website' && required('og:site_name') === 'D3 Orient', 'incorrect Open Graph identity');
  check(required('og:title') === title && required('twitter:title') === title, 'social titles differ from the title');
  check(required('og:description') === description && required('twitter:description') === description, 'social descriptions differ from the description');
  check(required('og:url') === canonical, 'og:url differs from the canonical');
  check(required('og:image:width') === '1200' && required('og:image:height') === '630', 'incorrect preview dimensions');
  required('og:image:alt');
  required('og:locale');
  check(required('twitter:card') === 'summary_large_image', 'incorrect Twitter card');
  const image = required('og:image');
  const asset = file.endsWith('tire-calculator.html') ? previewImages[1] : previewImages[0];
  check(image === `${publicOrigin}/${asset}` && hasAsset(asset), 'og:image must resolve to its valid PNG');
  check(required('twitter:image') === image, 'twitter:image differs from og:image');
  const depth = file.split('/').length - 1;
  for (const rel of ['icon', 'mask-icon']) {
    const icons = links.filter((link) => link.get('rel') === rel);
    check(icons.length === 1 && icons[0].get('href') === `${'../'.repeat(depth)}favicon.svg` && hasAsset('favicon.svg'),
      `${rel} must resolve to the shared favicon`);
  }
  check(ld.length === 1, 'expected exactly one JSON-LD script');
  for (const [, script] of ld) {
    try { JSON.parse(script); } catch { check(false, 'invalid JSON-LD'); }
  }
}

export function breadcrumbList(...trail) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [['Home', `${publicOrigin}/`], ...trail].map(([name, item], index) => ({
      '@type': 'ListItem', position: index + 1, name, item
    }))
  };
}

const faqQuestions = {
  en: ['What tire diameter difference is safe?', 'How do rim width and offset affect clearance?', 'How does tire size change the speedometer reading?'],
  es: ['¿Qué diferencia de diámetro del neumático es segura?', '¿Cómo afectan el ancho de la llanta y el ET a la holgura?', '¿Cómo afecta el tamaño del neumático a la lectura del velocímetro?'],
  fr: ['Quel écart de diamètre des pneus est acceptable ?', 'Comment la largeur de jante et le déport affectent-ils le dégagement ?', 'Comment la dimension des pneus change-t-elle la lecture du compteur ?'],
  de: ['Welche Abweichung beim Reifendurchmesser ist vertretbar?', 'Wie wirken sich Felgenbreite und ET auf die Freigängigkeit aus?', 'Wie beeinflusst die Reifengröße die Tachoanzeige?']
};
const noteKeys = ['noteDiameter', 'noteOffset', 'noteSpeed'];

export function calculatorFaq(html, lang) {
  return {
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: noteKeys.map((key, index) => {
      const note = html.match(new RegExp(`<p data-i18n="${key}">([^<]+)</p>`))?.[1];
      if (!note) throw new Error(`Tire calculator FAQ note ${key} is missing.`);
      return {
        '@type': 'Question', name: faqQuestions[lang][index],
        acceptedAnswer: { '@type': 'Answer', text: decodeHtml(note) }
      };
    })
  };
}

export function coreGraph(source, html, { canonical, title, description }, name) {
  if (source === 'engines/volvo-b5202.html') return [];
  if (source === 'index.html') {
    return ['WebSite', 'Organization'].map((type) => ({ '@type': type, name: 'D3 Orient', url: canonical,
      ...(type === 'WebSite' ? { inLanguage: languages } : {}) }));
  }
  const trail = breadcrumbList([name, canonical]);
  if (source.startsWith('pcd/')) return [breadcrumbList(['PCD Database', `${publicOrigin}/pcd.html`], [title, canonical])];
  if (['tire-calculator.html', 'pcd.html', 'fuel.html', 'engines.html', 'oil-guide.html'].includes(source)) {
    const application = { '@type': 'WebApplication', name, url: canonical, description, inLanguage: languages };
    if (source !== 'tire-calculator.html') return [application, trail];
    return [{
      ...application, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript', isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }
    }, trail, calculatorFaq(html, 'en')];
  }
  return [{ '@type': 'WebPage', name, url: canonical, description, inLanguage: 'en' }, trail];
}

function jsonLd(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export function localizeStructuredData(html, { source, lang, canonical, title, description }) {
  const sourceCanonical = source === 'index.html' ? `${publicOrigin}/` : `${publicOrigin}/${source}`;
  const homeCanonical = `${publicOrigin}/${lang}/index.html`;
  return html.replace(ldScripts, (_, script) => {
    const document = JSON.parse(script);
    const graph = document['@graph'].map((node) => {
      if (node['@type'] === 'FAQPage') return calculatorFaq(html, lang);
      const result = { ...node };
      if (Object.hasOwn(result, 'inLanguage')) result.inLanguage = lang;
      if (result.url === sourceCanonical) result.url = canonical;
      if (result['@type'] === 'WebApplication') {
        result.name = title;
        result.description = description;
      }
      if (result['@type'] === 'BreadcrumbList') {
        const home = { es: 'Inicio', fr: 'Accueil', de: 'Startseite' }[lang];
        result.itemListElement = result.itemListElement.map((item) => {
          if (item.item === sourceCanonical) return { ...item, item: canonical, name: title };
          if (item.item === `${publicOrigin}/`) return { ...item, item: homeCanonical, name: home };
          return item;
        });
      }
      return result;
    });
    return `<script type="application/ld+json">${jsonLd({ ...document, '@graph': graph })}</script>`;
  });
}

export function renderSeoHead({ title, description, canonical, relative = '', image = 'default', graph = [] }) {
  const imageUrl = `${publicOrigin}/assets/og/${image}.png`;
  const alt = image === 'tire-calculator'
    ? 'D3 Orient Tire and Rim Calculator comparing 205/55 R16 to 225/45 R17'
    : 'D3 Orient — Compare before you buy';
  const meta = (attribute, key, value) => `  <meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
  return [
    '  <!-- seo:start -->',
    `  <link rel="icon" type="image/svg+xml" href="${relative}favicon.svg">`,
    `  <link rel="mask-icon" href="${relative}favicon.svg" color="#0f766e">`,
    meta('name', 'theme-color', '#0f766e'),
    ...[
      ['type', 'website'], ['site_name', 'D3 Orient'], ['title', title], ['description', description],
      ['url', canonical], ['image', imageUrl], ['image:width', '1200'], ['image:height', '630'],
      ['image:alt', alt], ['locale', 'en_US']
    ].map(([key, value]) => meta('property', `og:${key}`, value)),
    ...[
      ['card', 'summary_large_image'], ['title', title], ['description', description], ['image', imageUrl]
    ].map(([key, value]) => meta('name', `twitter:${key}`, value)),
    ...(graph.length ? [`  <script type="application/ld+json">${jsonLd({ '@context': 'https://schema.org', '@graph': graph })}</script>`] : []),
    '  <!-- seo:end -->'
  ].join('\n');
}
