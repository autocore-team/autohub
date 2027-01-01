import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { checkShape } from './schema-check.mjs';
import { loadCatalog, validateCatalog } from './validate.mjs';
import { breadcrumbList, renderSeoHead } from '../site/seo-head.mjs';
import { publicOrigin } from '../site-sitemaps.mjs';

const { escapeHtml } = createRequire(import.meta.url)('../../assets/js/pcd-security.js');
const root = new URL('../../', import.meta.url);
const input = new URL('data/dtc/reference-pages/', root);
const out = new URL('dtc/', root);
const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const schema = JSON.parse(read(new URL('data/dtc/reference-page.schema.json', root)));

const diagnosticsUrl = code => '../diagnostics.html?dtc=' + code + '&amp;lang=en#dtc';
const pathFor = code => 'dtc/' + code.toLowerCase() + '.html';
const featuredCodes = ['P0128', 'P0171', 'P0300', 'P0335', 'P0420'];
const guideOrder = ['P0300', 'P0171', 'P0128', 'P0335', 'P0420'];
const shortGuideTitles = {
  P0300: 'Engine misfires',
  P0171: 'System too lean',
  P0128: 'Slow warm-up',
  P0335: 'Crankshaft position sensor',
  P0420: 'Catalyst efficiency'
};

function updateDiagnostics(catalog, definitions, html) {
  const records = new Map(catalog.records.map(record => [record.id, record]));
  const guides = new Map(definitions.map(data => [records.get(data.recordId).code, data]));
  function replaceBlock(page, marker, rows) {
    const start = '      <!-- ' + marker + ':start -->';
    const end = '      <!-- ' + marker + ':end -->';
    const head = page.indexOf(start);
    const tail = page.indexOf(end);
    if (head < 0 || tail < head || page.indexOf(start, head + start.length) !== -1 ||
      page.indexOf(end, tail + end.length) !== -1) throw new Error('Invalid Diagnostics block ' + marker);
    return page.slice(0, head + start.length) + '\n' + rows.join('\n') + '\n' + page.slice(tail);
  }
  const featured = featuredCodes.map(code => {
    const definition = guides.get(code);
    if (!definition) throw new Error('Missing featured DTC guide for ' + code);
    const title = escapeHtml(records.get(definition.recordId).definition.text.en.title);
    return '        <li><a href="?dtc=' + code + '#dtc" data-dtc-code="' + code + '">' +
      '<strong>' + code + '</strong> <span data-dtc-featured="' + code + '" lang="en">' + title +
      '</span><span class="diagnostics-arrow" aria-hidden="true">→</span></a></li>';
  });
  const order = [...guideOrder.filter(code => guides.has(code)), ...[...guides.keys()]
    .filter(code => !guideOrder.includes(code)).sort()];
  const guideCards = order.map(code => {
    const title = shortGuideTitles[code] ?? guides.get(code).heading;
    const key = shortGuideTitles[code] ? ' data-i18n="guide' + code + '"' : ' lang="en"';
    const art = 'assets/images/diagnostics/guide-' + code.toLowerCase() + '.webp';
    const image = fs.existsSync(new URL(art, root))
      ? '<span class="diagnostics-guide-art"><img src="' + art + '" width="640" height="480" loading="lazy" decoding="async" alt=""></span>' : '';
    return '        <li><a class="diagnostics-guide" href="' + pathFor(code) + '" data-dtc-reference="' + code +
      '" data-no-lang>' + image + '<span class="diagnostics-guide-code">' + code +
      ' <span class="dtc-language-badge" hidden>EN</span></span><strong' + key + '>' + escapeHtml(title) +
      '</strong><span class="diagnostics-arrow" aria-hidden="true">→</span></a></li>';
  });
  return replaceBlock(replaceBlock(html, 'dtc-featured', featured), 'dtc-guides', guideCards);
}

function makePage(data, catalog, shell, referenceIds) {
  const shapeErrors = checkShape(data, schema);
  if (shapeErrors.length) throw new Error(shapeErrors.join('\n'));
  const requirePage = (valid, message) => {
    if (!valid) throw new Error(data.recordId + ': ' + message);
  };
  const publishable = catalog.records.filter(record => record.namespace === 'obd2' &&
    record.publication === 'eligible' && record.definition.verification.status === 'verified');
  function getRecord(id) {
    const record = publishable.find(entry => entry.id === id);
    requirePage(record && publishable.filter(entry => entry.code === record.code).length === 1,
      'expected an unambiguous published record for ' + id);
    return record;
  }
  const record = getRecord(data.recordId);
  const review = new Date(data.reviewedOn);
  requirePage(Number.isFinite(review.valueOf()) && review.toISOString().slice(0, 10) === data.reviewedOn,
    'invalid review date');
  const catalogueSources = new Map(catalog.sources.map(source => [source.id, source]));
  const sources = new Map();
  for (const source of data.sources) {
    requirePage(!sources.has(source.id), 'duplicate source ' + source.id);
    const metadata = ['publisher', 'title', 'edition', 'url'];
    const resolved = source.catalogId ? catalogueSources.get(source.catalogId) : source;
    requirePage(source.catalogId
      ? resolved && !resolved.supersededBy && metadata.every(key => !Object.hasOwn(source, key))
      : metadata.every(key => source[key]), 'invalid source metadata for ' + source.id);
    const url = new URL(resolved.url);
    requirePage(url.protocol === 'https:' && !url.username && !url.password && !url.hash,
      'expected a direct HTTPS document URL for ' + source.id);
    sources.set(source.id, { ...resolved, scope: source.scope });
  }
  const references = [];
  function cite(evidence) {
    const source = sources.get(evidence.source);
    requirePage(source, 'unknown evidence source ' + evidence.source);
    requirePage(evidence.page !== undefined || !/\.pdf$/i.test(new URL(source.url).pathname),
      'expected a page for PDF evidence from ' + evidence.source);
    let index = references.findIndex(ref => ref.source === source && ref.page === evidence.page &&
      (ref.page !== undefined || ref.sections.has(evidence.section)));
    if (index === -1) index = references.push({ source, page: evidence.page, sections: new Set() }) - 1;
    references[index].sections.add(evidence.section);
    const number = index + 1;
    return '<sup><a href="#source-' + number + '" aria-label="Source ' + number + '">[' + number + ']</a></sup>';
  }
  const citedText = claim => {
    const text = escapeHtml(claim.text);
    const citations = [...new Set(claim.evidence.map(cite))].join(' ');
    return (claim.emphasis ? '<strong>' + text + '</strong>' : text) + ' ' + citations;
  };
  const definition = data.definitionClaim ?? {
    text: record.definition.text.en.explanation,
    evidence: record.definition.evidence.map(ref => {
      const [sourceId, locatorId] = ref.split('#');
      const doc = catalogueSources.get(sourceId);
      const source = data.sources.find(entry => entry.catalogId === sourceId);
      const locator = doc?.locators.find(entry => entry.id === locatorId);
      requirePage(source && locator?.pdfPage && !doc.supersededBy, 'missing current PDF citation for the canonical definition');
      return { source: source.id, page: locator.pdfPage, section: locator.section };
    })
  };
  const definitionText = citedText(definition);
  const introClaims = (data.introClaims ?? []).map(claim => {
    requirePage(!Object.hasOwn(claim, 'question'), 'introductory claims cannot have questions');
    return '    <p>' + citedText(claim) + '</p>';
  });
  const ids = new Set(['definition', 'related-codes', 'sources']);
  const sections = data.sections.map(section => {
    requirePage(!ids.has(section.id) && !/^source-\d+$/.test(section.id), 'duplicate section ' + section.id);
    ids.add(section.id);
    const faq = section.format === 'faq';
    const list = { bullets: 'ul', steps: 'ol' }[section.format];
    const tag = list ? 'li' : 'p';
    const claims = section.claims.map(claim => {
      requirePage(faq === Object.hasOwn(claim, 'question'), 'a question is required only for FAQ entries in ' + section.id);
      const question = faq ? '    <h3>' + escapeHtml(claim.question) + '</h3>\n' : '';
      return question + '    <' + tag + '>' + citedText(claim) + '</' + tag + '>';
    }).join('\n');
    return [
      '  <section id="' + section.id + '"' + (section.format === 'steps' ? ' class="dtc-reference-checks"' : '') + '>',
      '    <h2>' + escapeHtml(section.heading) + '</h2>',
      list ? '    <' + list + '>\n' + claims + '\n    </' + list + '>' : claims,
      ...(section.figure ? renderFigure(section.figure, citedText) : []),
      ...(section.table ? renderTable(section.table, citedText) : []),
      '  </section>'
    ].join('\n');
  });
  const related = [...new Set([...(record.relatedRecordIds ?? []), ...data.additionalRelatedRecordIds])].map(getRecord);
  requirePage(!related.includes(record), 'a reference page cannot link to its own code as related');
  const relatedLinks = related.map(entry => {
    const href = referenceIds.has(entry.id) ? '../' + pathFor(entry.code) : diagnosticsUrl(entry.code);
    return '      <li><a data-preserve-url-lang href="' + href + '">' + entry.code
      + ' — ' + escapeHtml(entry.definition.text.en.title) + '</a></li>';
  }).join('\n');
  const sourceGroups = Map.groupBy(references, ref => ref.source);
  const sourceLinks = [...sourceGroups].map(([source, pages]) => {
    const pageLinks = pages.toSorted((a, b) => a.page - b.page).map(ref => {
      const url = new URL(source.url);
      if (ref.page !== undefined) url.hash = 'page=' + ref.page;
      const number = references.indexOf(ref) + 1;
      const sections = escapeHtml([...ref.sections].join(' · '));
      const locator = ref.page === undefined ? sections : 'PDF p. ' + ref.page;
      const detail = ref.page === undefined ? '' : ' — ' + sections;
      return '          <li id="source-' + number + '"><a href="' + escapeHtml(url.href) + '">' + locator
        + '</a>' + detail + '</li>';
    }).join('\n');
    const attribution = [source.publisher, source.title, source.edition].filter(Boolean).join(' · ');
    return [
      '      <li>', '        <h3>' + escapeHtml(attribution) + '</h3>',
      '        <p>' + escapeHtml(source.scope) + '</p>', '        <ul>', pageLinks, '        </ul>', '      </li>'
    ].join('\n');
  }).join('\n');
  const path = pathFor(record.code);
  const canonical = publicOrigin + '/' + path;
  const heading = record.code + ' – ' + data.heading;
  const title = heading + ' | D3 Orient';
  const date = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(review);
  const head = renderSeoHead({ title, description: data.description, canonical, relative: '../',
    graph: [breadcrumbList(['Diagnostics', publicOrigin + '/diagnostics.html'], [record.code, canonical])] });
  const html = [
    '<!doctype html>', '<!-- Generated by npm run dtc:pages:generate. Do not edit. -->', '<html lang="en">', '<head>',
    '  <meta charset="utf-8">', '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    '  <title>' + escapeHtml(title) + '</title>',
    '  <meta name="description" content="' + escapeHtml(data.description) + '">',
    '  <link rel="canonical" href="' + canonical + '">', head,
    '  <link rel="stylesheet" href="../assets/css/site-shell.css">',
    '  <link rel="stylesheet" href="../assets/css/dtc-reference.css">',
    '  <script src="../assets/js/site-shell.js" defer></script>',
    '</head>', '<body data-language-mode="en-only">', shell.header,
    '<main class="dtc-reference" id="main">',
    '  <nav class="dtc-reference-breadcrumb" aria-label="Breadcrumb">',
    '    <a href="../index.html">Home</a><span aria-hidden="true"> / </span>',
    '    <a data-preserve-url-lang href="../diagnostics.html#dtc">Diagnostics</a><span aria-hidden="true"> / </span>',
    '    <span aria-current="page">' + record.code + '</span>', '  </nav>',
    '  <article aria-labelledby="dtc-reference-title">',
    '  <header class="dtc-reference-intro" id="definition">',
    '    <h1 id="dtc-reference-title">' + escapeHtml(heading) + '</h1>',
    '    <p>' + definitionText + '</p>',
    ...introClaims,
    '    <p><a data-preserve-url-lang href="' + diagnosticsUrl(record.code) + '">Back to ' + record.code + ' in Diagnostics</a></p>',
    '    <p class="dtc-reference-reviewed">Reviewed <time datetime="' + data.reviewedOn + '">' + date + '</time></p>',
    '  </header>', ...sections,
    '  <section id="related-codes">', '    <h2>Related codes</h2>', '    <ul>', relatedLinks, '    </ul>', '  </section>',
    '  <section id="sources">', '    <h2>Sources</h2>', '    <ul class="dtc-reference-sources">', sourceLinks,
    '    </ul>', '  </section>',
    '  </article>', '</main>', shell.footer, '</body>', '</html>', ''
  ].join('\n');
  return { path, html };
}

function renderFigure(figure, citedText) {
  const asset = 'assets/diagrams/' + figure.image;
  if (!fs.existsSync(new URL(asset, root))) throw new Error('Missing DTC diagram: ' + asset);
  return [
    '    <figure class="dtc-reference-figure">',
    '      <img src="../' + escapeHtml(asset) + '" width="' + figure.width + '" height="' + figure.height
      + '" alt="' + escapeHtml(figure.alt) + '">',
    '      <figcaption>' + citedText(figure.caption) + '</figcaption>',
    '    </figure>'
  ];
}

function renderTable(table, citedText) {
  return [
    '    <table class="dtc-reference-table">',
    '      <caption>' + citedText(table.caption) + '</caption>',
    '      <thead><tr><th scope="col">' + escapeHtml(table.labelHeading) + '</th><th scope="col">'
      + escapeHtml(table.valueHeading) + '</th></tr></thead>',
    '      <tbody>',
    ...table.rows.map(row => '        <tr><th scope="row">' + escapeHtml(row.label) + '</th><td>'
      + escapeHtml(row.value) + '</td></tr>'),
    '      </tbody>',
    '    </table>'
  ];
}

export function buildReferencePages(catalog, definitions, diagnostics) {
  const relative = block => block.replace(/ (href|src)="(?!https?:|#)([^"]+)"/g, ' $1="../$2"');
  const header = diagnostics.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0]
    ?.replace(/\n *<div class="site-language-switcher"[^>]*>[\s\S]*?<\/div>/, '')
    .replace(' class="active" aria-current="page"', '')
    .replace('href="diagnostics.html"', 'data-preserve-url-lang href="diagnostics.html"');
  const footer = diagnostics.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
  if (!header || !footer || header.includes('data-lang=')) throw new Error('Missing Diagnostics shell');
  const paths = new Set();
  const referenceIds = new Set(definitions.map(data => data.recordId));
  return definitions.map(data => {
    const page = makePage(data, catalog, { header: relative(header), footer: relative(footer) }, referenceIds);
    if (paths.has(page.path)) throw new Error('Duplicate DTC reference page ' + page.path);
    paths.add(page.path);
    return page;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const catalog = loadCatalog();
    const errors = validateCatalog(catalog);
    if (errors.length) throw new Error(errors.join('\n'));
    const definitions = fs.readdirSync(input).filter(file => file.endsWith('.json')).sort()
      .map(file => JSON.parse(read(new URL(file, input))));
    const diagnosticsFile = new URL('diagnostics.html', root);
    const diagnostics = read(diagnosticsFile);
    const pages = buildReferencePages(catalog, definitions, diagnostics);
    const updatedDiagnostics = updateDiagnostics(catalog, definitions, diagnostics);
    const expected = new Set(pages.map(page => page.path.split('/')[1]));
    for (const file of fs.existsSync(out) ? fs.readdirSync(out) : []) {
      if (file.endsWith('.html') && !expected.has(file)) throw new Error('Unmanaged DTC reference page: dtc/' + file);
    }
    const check = process.argv.includes('--check');
    if (check && diagnostics !== updatedDiagnostics) {
      throw new Error('Diagnostics code and guide cards are stale. Run npm run dtc:pages:generate.');
    }
    if (!check) fs.mkdirSync(out, { recursive: true });
    for (const { path, html } of pages) {
      const file = new URL(path, root);
      if (fs.existsSync(file) && read(file) === html) continue;
      if (check) throw new Error(path + ' is stale. Run npm run dtc:pages:generate.');
      fs.writeFileSync(file, html);
    }
    if (!check && diagnostics !== updatedDiagnostics) fs.writeFileSync(diagnosticsFile, updatedDiagnostics);
    console.log('DTC reference pages ' + (check ? 'are current' : 'generated') + ' (' + pages.length + ').');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
