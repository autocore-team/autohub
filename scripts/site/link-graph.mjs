import path from 'node:path';
import { createRequire } from 'node:module';
import { enginePageMaker, searchCore } from '../engines/engine-page-selection.mjs';
import { generationLabel } from '../pcd/page-names.mjs';

const { escapeHtml } = createRequire(import.meta.url)('../../assets/js/pcd-security.js');
const compare = (left, right) => left < right ? -1 : Number(left > right);
const byLabel = (left, right) => compare(left.label, right.label) || compare(left.path, right.path);
const recordMap = (records) => records instanceof Map ? records : new Map(records.map((record) => [record.id, record]));
const modelIdentity = (record) => [record.makerSlug, record.modelSlug].join('/');
export const patternKey = ({ holes, diameterMm }) => `${holes}x${diameterMm}`;
export const patternCategory = (file) => file.match(/^pcd\/bolt-pattern\/(\d+x\d+(?:\.\d+)?)\.html$/)?.[1];

export function managedBlock(html, kind, file) {
  const start = `<!-- links:${kind}:start -->`;
  const end = `<!-- links:${kind}:end -->`;
  const starts = html.split(start).length - 1;
  const ends = html.split(end).length - 1;
  if (!starts && !ends) return null;
  if (starts !== 1 || ends !== 1 || html.indexOf(start) > html.indexOf(end)) {
    throw new Error(`${file} has unbalanced or duplicate ${kind} link markers.`);
  }
  return html.slice(html.indexOf(start) + start.length, html.indexOf(end));
}

export function internalLinks(html, file) {
  const page = new URL(file === 'index.html' ? '/' : `/${file}`, 'https://d3orient.com/');
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const links = [];
  for (const [tag] of markup.matchAll(/<a\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const href = tag.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!href) continue;
    const url = new URL((href[1] ?? href[2] ?? href[3]).replaceAll('&amp;', '&'), page);
    if (url.origin !== page.origin) continue;
    const target = decodeURIComponent(url.pathname.slice(1).replace(/\/$/, '/index.html')) || 'index.html';
    const rel = tag.match(/\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const nofollow = !!rel && (rel[1] ?? rel[2] ?? rel[3]).toLowerCase().split(/\s+/).includes('nofollow');
    links.push({ url, target, fragment: url.hash.slice(1), noLang: /\bdata-no-lang\b/.test(tag), nofollow });
  }
  return links;
}

export function crawlableLinks(html, file) {
  return internalLinks(html, file).filter(({ nofollow }) => !nofollow)
    .map(({ target, fragment, noLang }) => ({ target, fragment, noLang }));
}

function pcdPages(manifest, records) {
  const byId = recordMap(records);
  return manifest.map((entry) => {
    const category = patternCategory(entry.path);
    if (entry.recordId === null && entry.origin === 'manual' && category) {
      return { ...entry, makerSlug: 'bolt-pattern', makerName: 'Bolt patterns', label: `${category} bolt pattern` };
    }
    const record = byId.get(entry.recordId);
    if (!record) throw new Error(`${entry.path} references missing PCD record ${entry.recordId}.`);
    return { ...entry, record, makerSlug: record.makerSlug, makerName: record.maker,
      label: [record.maker, record.model, generationLabel(record)].filter(Boolean).join(' ') };
  });
}

function enginePages(manifest, records) {
  const byId = recordMap(records);
  const pages = manifest.map((entry) => {
    const record = byId.get(entry.recordId);
    if (!record) throw new Error(`${entry.path} references missing engine record ${entry.recordId}.`);
    const { name, slug } = enginePageMaker(record);
    const label = searchCore.primaryIdentity(record).value;
    return { ...entry, record, makerSlug: slug, makerName: name, label };
  });
  const counts = new Map();
  for (const { makerSlug, label } of pages) {
    const key = `${makerSlug}:${label}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return pages.map((page) => {
    const application = page.record.applications?.[0];
    return counts.get(`${page.makerSlug}:${page.label}`) > 1 && typeof application === 'string'
      ? { ...page, label: `${page.label} — ${application}` } : page;
  });
}

function makerIndex(pages, prefix) {
  const groups = new Map();
  for (const { makerSlug, makerName, path, label } of pages.sort((a, b) => compare(a.makerName, b.makerName) || byLabel(a, b))) {
    if (!groups.has(makerSlug)) groups.set(makerSlug, { makerSlug, makerName, anchor: `${prefix}-${makerSlug}`, pages: [] });
    groups.get(makerSlug).pages.push({ path, label });
  }
  for (const group of groups.values()) group.pages.sort(byLabel);
  return [...groups.values()];
}

export function pcdIndex(manifest, records) {
  return makerIndex(pcdPages(manifest, records), 'make');
}

export function engineIndex(manifest, records) {
  return makerIndex(enginePages(manifest, records), 'engine');
}

function firstGeneratedPages(pages, makerPriority, limit) {
  const ranks = new Map(makerPriority.map((maker, index) => [maker, index]));
  const rank = ({ makerSlug }) => ranks.get(makerSlug) ?? ranks.size;
  return pages.filter(({ origin }) => origin === 'generated')
    .sort((a, b) => rank(a) - rank(b) || compare(a.path, b.path)).slice(0, limit);
}

export function homepageBrowsePages(pcd, engines, { pcdRecords, engineRecords, pcdMakerPriority, engineMakerPriority }) {
  const fitmentPages = pcdPages(pcd, pcdRecords);
  const specificationPages = enginePages(engines, engineRecords);
  const manualPcd = fitmentPages.filter(({ origin, catalogOnly }) => origin === 'manual' && !catalogOnly)
    .sort((a, b) => compare(a.path, b.path))
    .map(({ path, label, record }) => ({
      path, label: record ? `${record.maker} ${record.model}` : label, noLang: true
    }));
  const engineLink = ({ path, label, makerName, localized }) => ({
    path, label: `${makerName} ${label}`, noLang: !localized
  });
  return [
    ...manualPcd,
    ...specificationPages.filter(({ path, origin }) => path === 'engines/volvo-b5202.html' && origin === 'manual').map(engineLink),
    ...firstGeneratedPages(fitmentPages, pcdMakerPriority, 8).map(({ path, label }) => ({ path, label, noLang: true })),
    ...firstGeneratedPages(specificationPages, engineMakerPriority, 4).map(engineLink)
  ];
}

export function renderBrowseBlock(pages, { browseTitle, browseLead }) {
  return [
    '    <!-- links:browse:start -->',
    '    <section class="section link-browse" aria-labelledby="browseTitle">',
    '      <div class="section-heading">',
    `        <h2 id="browseTitle" data-i18n="browseTitle">${escapeHtml(browseTitle)}</h2>`,
    `        <p data-i18n="browseLead">${escapeHtml(browseLead)}</p>`,
    '      </div>',
    '      <ul>',
    ...pages.map(({ path, label, noLang }) => {
      const badge = noLang ? ' <span class="link-language" lang="en">EN</span>' : '';
      return `        <li><a href="/${escapeHtml(path)}"${noLang ? ' data-no-lang' : ''}>${escapeHtml(label)}</a>${badge}</li>`;
    }),
    '      </ul>',
    '    </section>',
    '    <!-- links:browse:end -->'
  ].join('\n');
}

export function relatedPcd(record, manifest, records, limit = 8) {
  const candidates = pcdPages(manifest, records)
    .filter((page) => page.record && !page.catalogOnly && page.recordId !== record.id).sort(byLabel);
  const generations = candidates.filter((page) =>
    modelIdentity(page.record) === modelIdentity(record) && page.record.generation !== record.generation).slice(0, limit);
  const used = new Set(generations.map((page) => page.path));
  const pattern = patternKey(record.boltPattern);
  const samePattern = candidates.filter((page) => !used.has(page.path) && patternKey(page.record.boltPattern) === pattern).slice(0, 6);
  return { generations, samePattern };
}

export function relatedEngines(record, manifest, records, limit = 8) {
  const { slug } = enginePageMaker(record);
  return enginePages(manifest, records).filter((page) => page.recordId !== record.id && page.makerSlug === slug)
    .sort(byLabel).slice(0, limit);
}

function anchor({ path: target, label, fragment }, source, noLang) {
  const relative = path.posix.relative(path.posix.dirname(source), target);
  const href = fragment ? `${relative}#${fragment}` : relative;
  return `<a href="${escapeHtml(href)}"${noLang ? ' data-no-lang' : ''}>${escapeHtml(label)}</a>`;
}

function linkList(pages, source, noLang, indent) {
  return [
    `${indent}<ul>`,
    ...pages.map((page) => `${indent}  <li>${anchor(page, source, noLang)}</li>`),
    `${indent}</ul>`
  ].join('\n');
}

export function renderIndexBlock(groups, { source, title }) {
  return [
    '    <!-- links:index:start -->',
    '    <section class="link-index" aria-labelledby="linkIndexTitle">',
    `      <h2 id="linkIndexTitle" data-i18n="browseIndex">${escapeHtml(title)}</h2>`,
    ...groups.flatMap(({ makerName, anchor, pages }) => [
      `      <details class="link-index-group" id="${escapeHtml(anchor)}">`,
      `        <summary>${anchor === 'make-bolt-pattern' ? `<span data-i18n="browseBoltPatterns">${escapeHtml(makerName)}</span>` : escapeHtml(makerName)} <span class="count">${pages.length}</span></summary>`,
      linkList(pages, source, true, '        '),
      '      </details>'
    ]),
    '    </section>',
    '    <!-- links:index:end -->'
  ].join('\n');
}

export function renderRelatedBlock(groups, { source, noLang = false, more }) {
  const populated = groups.filter(({ pages }) => pages.length);
  return [
    '    <!-- links:related:start -->',
    ...(!populated.length && !more ? [] : [
      '    <section class="panel related-links" aria-label="Related pages">',
      ...populated.flatMap(({ title, pages }) => [
        `      <h2>${escapeHtml(title)}</h2>`,
        linkList(pages, source, noLang, '      ')
      ]),
      ...(more ? [`      <p>${anchor(more, source, false)}</p>`] : []),
      '    </section>'
    ]),
    '    <!-- links:related:end -->'
  ].join('\n');
}

export function pcdRelatedBlock(record, manifest, records, { source, hasBoltPage }) {
  const { generations, samePattern } = relatedPcd(record, manifest, records);
  const pattern = patternKey(record.boltPattern);
  const patternLinks = hasBoltPage
    ? [{ path: `pcd/bolt-pattern/${pattern}.html`, label: `Browse ${pattern} bolt patterns` }, ...samePattern]
    : samePattern;
  return renderRelatedBlock([
    { title: 'Other generations of this model', pages: generations },
    { title: 'Same bolt pattern', pages: patternLinks }
  ], { source, more: { path: 'pcd.html', fragment: `make-${record.makerSlug}`, label: `See all ${record.maker} fitment pages` } });
}

export function pcdCategoryBlock(pattern, manifest, records, source) {
  const matches = pcdPages(manifest, records).filter((page) =>
    page.origin === 'generated' && patternKey(page.record.boltPattern) === pattern).sort(byLabel);
  return renderRelatedBlock([{ title: `Generated ${pattern} fitment pages`, pages: matches.slice(0, 60) }], {
    source,
    more: matches.length > 60 ? { path: 'pcd.html', fragment: 'linkIndexTitle', label: 'See all fitment pages' } : undefined
  });
}

export function engineRelatedBlock(record, manifest, records, { source, localized }) {
  const { name, slug } = enginePageMaker(record);
  return renderRelatedBlock([
    { title: `Other ${name} engine pages`, pages: relatedEngines(record, manifest, records) }
  ], { source, noLang: localized, more: { path: 'engines.html', fragment: `engine-${slug}`, label: `See all ${name} engine pages` } });
}
