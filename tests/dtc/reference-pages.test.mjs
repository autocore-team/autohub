import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildReferencePages, readReferenceDefinitions } from '../../scripts/dtc/generate-reference-pages.mjs';
import { loadCatalog } from '../../scripts/dtc/validate.mjs';
import { crawlableLinks } from '../../scripts/site/link-graph.mjs';
import { readHead } from '../../scripts/site/seo-head.mjs';
import { sitemapChildren } from '../../scripts/site-sitemaps.mjs';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const diagnostics = read('diagnostics.html');
const referenceSources = readReferenceDefinitions();
const sourceFor = code => referenceSources.find(({ recordId }) => recordId === 'obd2-' + code.toLowerCase());
const pageSource = sourceFor('P0420');
const misfireSource = sourceFor('P0300');
const crankshaftSource = sourceFor('P0335');
const catalog = loadCatalog();
const build = (page = pageSource, records = catalog) => buildReferencePages(records,
  [page, ...referenceSources.filter(source => source !== pageSource)], diagnostics)[0];
const rendered = new Map(buildReferencePages(catalog, referenceSources, diagnostics).map(page => [page.code, page]));
function assertRelatedLink(html, code) {
  const href = rendered.has(code) ? '../' + rendered.get(code).path : '../diagnostics.html?dtc=' + code + '&amp;lang=en#dtc';
  assert.ok(html.includes('data-preserve-url-lang href="' + href + '"'), code);
}
const path = 'dtc/p0420.html';

test('P0420 is generated from the exact published definition and has static links and SEO', () => {
  const page = build();
  const canonicalRecord = catalog.records.find(record => record.id === pageSource.recordId);
  assert.equal(page.path, path);
  assert.equal(page.html, read(path));
  assert.equal(canonicalRecord.contentLevel, 'basic');
  assert.match(page.html, new RegExp(canonicalRecord.definition.text.en.explanation.replaceAll('.', '\\.')));
  assert.equal((page.html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(page.html, /<h2>Check before you replace<\/h2>\s*<ol>/);
  assert.match(page.html, /<html lang="en">[\s\S]*<body data-language-mode="en-only">/);
  assert.match(page.html, /data-preserve-url-lang href="\.\.\/diagnostics\.html\?dtc=P0420&amp;lang=en#dtc"/);
  assertRelatedLink(page.html, 'P0430');
  const [withoutRelatedGuide] = buildReferencePages(catalog, [pageSource], diagnostics);
  assert.match(withoutRelatedGuide.html, /data-preserve-url-lang href="\.\.\/diagnostics\.html\?dtc=P0430&amp;lang=en#dtc"/);
  assert.doesNotMatch(withoutRelatedGuide.html, /p0430\.html/);
  assert.match(page.html, /data-preserve-url-lang href="\.\.\/dtc\/p0300\.html"/);
  assert.ok(crawlableLinks(diagnostics, 'diagnostics.html').some(link => link.target === path));
  const head = readHead(page.html);
  assert.equal(head.canonical, 'https://d3orient.com/dtc/p0420.html');
  assert.equal(JSON.parse(head.ld[0][1])['@graph'][0]['@type'], 'BreadcrumbList');
  assert.equal(sitemapChildren.flatMap(file =>
    Array.from(read(file).matchAll(/<loc>https:\/\/d3orient\.com\/dtc\/p0420\.html<\/loc>/g))).length, 1);
  const pdfLinks = [...page.html.matchAll(/<li id="source-\d+"><a href="([^"]+)"/g)].map(([, href]) => href);
  assert.ok(pdfLinks.length >= pageSource.sources.length);
  assert.equal(pdfLinks.length, new Set(pdfLinks).size);
  for (const [, id] of page.html.matchAll(/<sup><a href="#(source-\d+)"/g)) {
    assert.ok(page.html.includes('id="' + id + '"'), id);
  }
});

test('P0300 is a cited static reference with distinct SEO and the intended related destinations', () => {
  const page = rendered.get('P0300');
  assert.equal(page.path, 'dtc/p0300.html');
  assert.equal(page.html, read(page.path));
  assert.equal((page.html.match(/<h1\b/g) ?? []).length, 1);
  assert.ok(crawlableLinks(diagnostics, 'diagnostics.html').some(link => link.target === page.path));
  assert.match(page.html, /data-preserve-url-lang href="\.\.\/diagnostics\.html" data-shell-i18n="navDiagnostics"/);
  const head = readHead(page.html);
  assert.equal(head.canonical, 'https://d3orient.com/dtc/p0300.html');
  assert.equal(JSON.parse(head.ld[0][1])['@graph'][0]['@type'], 'BreadcrumbList');
  assert.equal(sitemapChildren.flatMap(file =>
    [...read(file).matchAll(/<loc>https:\/\/d3orient\.com\/dtc\/p0300\.html<\/loc>/g)]).length, 1);
  assert.match(page.html, /data-preserve-url-lang href="\.\.\/dtc\/p0420\.html"/);
  assert.match(page.html, /data-preserve-url-lang href="\.\.\/dtc\/p0171\.html"/);
  for (const code of ['P0301', 'P0302', 'P0303', 'P0304', 'P0305', 'P0306', 'P0307', 'P0308', 'P0172']) {
    assertRelatedLink(page.html, code);
  }
  const faq = page.html.match(/<section id="faq">([\s\S]*?)<\/section>/)[1];
  assert.ok([...faq.matchAll(/<h3>[^<]+<\/h3>\s*<p>[^<]+<sup><a href="#source-\d+"/g)].length >= 5);
  const intro = page.html.match(/<header class="dtc-reference-intro" id="definition">([\s\S]*?)<\/header>/)[1];
  const introParagraphs = [...intro.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(([, paragraph]) => paragraph);
  assert.match(introParagraphs[1], /^P0300 does not automatically mean you need new spark plugs or ignition coils\.[\s\S]+<sup>/);
  assert.match(introParagraphs[2], /^If the check-engine light flashes while the engine is running,[\s\S]+2015 Ford Transit Connect[\s\S]+<sup>/);
  assert.match(page.html, /<h2>Why replacing parts can get expensive<\/h2>\s*<p>Hypothetical example\.[\s\S]+?<\/p>\s*<p>A documented GM example\.[\s\S]+?PI1178F/);
  const uncitedIntro = structuredClone(misfireSource);
  uncitedIntro.introClaims[0].evidence = [];
  assert.throws(() => buildReferencePages(catalog, [uncitedIntro], diagnostics), /expected at least 1 items/);
});

test('P0171 publishes the evidence-backed guide and preserves the intended related links', () => {
  const page = rendered.get('P0171');
  assert.equal(page.path, 'dtc/p0171.html');
  assert.equal(page.html, read(page.path));
  assert.equal((page.html.match(/<h1\b/g) ?? []).length, 1);
  assert.ok(crawlableLinks(diagnostics, 'diagnostics.html').some(link => link.target === page.path));
  const head = readHead(page.html);
  assert.equal(head.canonical, 'https://d3orient.com/dtc/p0171.html');
  assert.equal(JSON.parse(head.ld[0][1])['@graph'][0]['@type'], 'BreadcrumbList');
  assert.equal(sitemapChildren.flatMap(file =>
    [...read(file).matchAll(/<loc>https:\/\/d3orient\.com\/dtc\/p0171\.html<\/loc>/g)]).length, 1);
  assert.match(page.html, /<p>The engine controller detected a lean condition on Bank 1\. This may indicate too much air, too little fuel, or misleading sensor feedback\. <sup>/);
  assert.doesNotMatch(page.html, /The engine controller detected a lean mixture on bank 1, meaning/);
  assert.match(page.html, /<strong>P0171 does not automatically mean your oxygen sensor needs replacing\.<\/strong> <sup>/);
  assert.match(page.html, /<h2>Check before you replace<\/h2>\s*<ol>/);
  assert.match(page.html, /MC-10185095-0001\.pdf#page=3/);
  assert.match(page.html, /data-preserve-url-lang href="\.\.\/dtc\/p0300\.html"/);
  for (const code of ['P0172', 'P0174', 'P0101', 'P0131']) {
    assertRelatedLink(page.html, code);
  }
  const faq = page.html.match(/<section id="faq">([\s\S]*?)<\/section>/)[1];
  assert.equal([...faq.matchAll(/<h3>[^<]+<\/h3>\s*<p>[^<]+<sup><a href="#source-\d+"/g)].length, 7);
  assert.match(faq, /<h3>Can a faulty MAF sensor cause P0171\?<\/h3>/);
  assert.match(page.html, /tsb98-23-10\.pdf#page=2/);

  const leanMixture = page.html.match(/<section id="lean-mixture">([\s\S]*?)<\/section>/)[1];
  assert.match(leanMixture, /<img src="\.\.\/assets\/diagrams\/maf-airflow\.svg"[^>]+alt="[^"]+bypass the MAF[^"]*">/);
  assert.match(leanMixture, /<figcaption>[^<]+<sup><a href="#source-\d+"/);
  const trim = page.html.match(/<section id="fuel-trim">([\s\S]*?)<\/section>/)[1];
  assert.match(trim, /<caption>Bank 1 total fuel correction\. Ford TSB 04-17-4, PDF page 2,[^<]+<sup><a href="#source-\d+"/);
  assert.match(trim, /<th scope="row">Idle<\/th><td>\+31%<\/td>/);
  assert.match(trim, /<th scope="row">2,500 RPM<\/th><td>\+12%<\/td>/);
  assert.match(trim, /<th scope="row">Difference<\/th><td>19 percentage points<\/td>/);
});

test('P0128 publishes two accessible figures, the coolant warning and cited diagnostics', () => {
  const page = rendered.get('P0128');
  assert.equal(page.path, 'dtc/p0128.html');
  assert.equal(page.html, read(page.path));
  assert.equal((page.html.match(/<h1\b/g) ?? []).length, 1);
  assert.ok(crawlableLinks(diagnostics, 'diagnostics.html').some(link => link.target === page.path));
  const head = readHead(page.html);
  assert.equal(head.canonical, 'https://d3orient.com/dtc/p0128.html');
  assert.equal(JSON.parse(head.ld[0][1])['@graph'][0]['@type'], 'BreadcrumbList');
  assert.equal(sitemapChildren.flatMap(file =>
    [...read(file).matchAll(/<loc>https:\/\/d3orient\.com\/dtc\/p0128\.html<\/loc>/g)]).length, 1);
  assert.match(page.html, /<strong>P0128 does not automatically mean your thermostat needs replacing\.<\/strong> <sup>/);
  assert.match(page.html, /<strong>Safety warning\. Never open a hot cooling system\.[^<]+<\/strong> <sup>/);
  assert.match(page.html, /<h2>Check before you replace<\/h2>\s*<ol>/);
  for (const code of ['P0116', 'P0117', 'P0118']) {
    assertRelatedLink(page.html, code);
  }
  for (const image of ['p0128-coolant-flow.svg', 'p0128-warmup.svg']) {
    assert.ok(page.html.includes('<img src="../assets/diagrams/' + image + '"'));
    assert.match(read('assets/diagrams/' + image), /<title[^>]*>[^<]+<\/title>\s*<desc[^>]*>[^<]+<\/desc>/);
  }
  assert.equal([...page.html.matchAll(/<figcaption>[^<]+<sup><a href="#source-\d+"/g)].length, 2);
  const faq = page.html.match(/<section id="faq">([\s\S]*?)<\/section>/)[1];
  assert.equal([...faq.matchAll(/<h3>[^<]+<\/h3>\s*<p>[^<]+<sup><a href="#source-\d+"/g)].length, 8);
});

test('P0335 publishes cited diagnostics, exact wheel geometry and accessible static figures', () => {
  const page = rendered.get('P0335');
  assert.equal(page.path, 'dtc/p0335.html');
  assert.equal(page.html, read(page.path));
  assert.ok(crawlableLinks(diagnostics, 'diagnostics.html').some(link => link.target === page.path));
  const head = readHead(page.html);
  assert.equal(head.canonical, 'https://d3orient.com/dtc/p0335.html');
  assert.equal(JSON.parse(head.ld[0][1])['@graph'][0]['@type'], 'BreadcrumbList');
  assert.equal(sitemapChildren.flatMap(file =>
    [...read(file).matchAll(/<loc>https:\/\/d3orient\.com\/dtc\/p0335\.html<\/loc>/g)]).length, 1);
  assert.match(page.html, /<strong>P0335 does not prove that the crankshaft position sensor itself has failed\.<\/strong> <sup>/);
  for (const code of ['P0336', 'P0340', 'P0341']) {
    assertRelatedLink(page.html, code);
  }
  for (const image of ['p0335-crankshaft-detection.svg', 'p0335-sensor-signals.svg', 'p0335-signal-dropout.svg']) {
    assert.ok(page.html.includes('<img src="../assets/diagrams/' + image + '"'));
    assert.match(read('assets/diagrams/' + image), /<title[^>]*>[^<]+<\/title>\s*<desc[^>]*>[^<]+<\/desc>/);
  }
  const wheel = read('assets/diagrams/p0335-crankshaft-detection.svg');
  const slots = [...wheel.matchAll(/class="tooth"[^>]+rotate\((\d+) 180 190\)/g)]
    .map(([, angle]) => Number(angle));
  assert.deepEqual(slots, Array.from({ length: 60 }, (_, i) => i * 6).filter(angle => angle !== 48 && angle !== 54));
  assert.equal([...page.html.matchAll(/<figcaption>[^<]+<sup><a href="#source-\d+"/g)].length, 3);
  const faq = page.html.match(/<section id="faq">([\s\S]*?)<\/section>/)[1];
  assert.equal([...faq.matchAll(/<h3>[^<]+<\/h3>\s*<p>[^<]+<sup><a href="#source-\d+"/g)].length, 10);
  assert.match(page.html, /<a href="https:\/\/www\.hella\.com\/[^"#]+">Checking the crankshaft sensor<\/a>/);
  assert.match(page.html, /MC-10137670-9999\.pdf#page=1/);
  const missingPdfPage = structuredClone(crankshaftSource);
  delete missingPdfPage.introClaims[0].evidence[0].page;
  assert.throws(() => buildReferencePages(catalog, [missingPdfPage], diagnostics), /expected a page for PDF evidence/);
});

test('P0420 leads with the replacement question and practical checks and keeps five cited FAQ answers visible', () => {
  const { html } = build();
  const headings = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map(([, heading]) => heading);
  assert.deepEqual(headings.slice(0, 3), [
    'Does P0420 mean you need a new catalytic converter?',
    'Check before you replace',
    'What the catalytic converter and oxygen sensors do'
  ]);
  assert.match(html, /<h2>Does P0420 mean you need a new catalytic converter\?<\/h2>\s*<p>Not necessarily\./);
  assert.ok(headings.indexOf('Frequently asked questions') < headings.indexOf('What the catalyst monitor detects'));
  const faq = html.match(/<section id="faq">([\s\S]*?)<\/section>/)[1];
  assert.doesNotMatch(faq, /<details|\shidden\b/);
  assert.deepEqual([...faq.matchAll(/<h3>([^<]+)<\/h3>\s*<p>[^<]+<sup><a href="#source-\d+"/g)]
    .map(([, question]) => question), [
    'Does P0420 always mean a bad catalytic converter?',
    'Can an exhaust leak trigger P0420?',
    'Can a faulty oxygen sensor cause P0420?',
    'Will clearing P0420 fix the problem?',
    'Can P0420 return after replacing the catalytic converter?'
  ]);
  const sources = html.match(/<section id="sources">([\s\S]*?)<\/section>/)[1];
  assert.equal((sources.match(/<h3>/g) ?? []).length, 6);
  for (const source of pageSource.sources) assert.ok(sources.includes(source.scope.replaceAll('&', '&amp;')));

  const missingAnswerEvidence = structuredClone(pageSource);
  missingAnswerEvidence.sections.find(section => section.format === 'faq').claims[0].evidence = [];
  assert.throws(() => build(missingAnswerEvidence), /expected at least 1 items/);
  const missingQuestion = structuredClone(pageSource);
  delete missingQuestion.sections.find(section => section.format === 'faq').claims[0].question;
  assert.throws(() => build(missingQuestion), /a question is required/);
});

test('the exhaust leak example cites GM and stays within the 2013 ZW9 and L96 applications', () => {
  const faq = pageSource.sections.find(section => section.format === 'faq');
  const claim = faq.claims.find(claim => claim.question === 'Can an exhaust leak trigger P0420?');
  assert.match(claim.text, /certain 2013 Chevrolet Silverado and GMC Sierra chassis cabs \(RPO ZW9\) with the 6\.0 L engine \(RPO L96\)/);
  const gm = catalog.sources.find(source => source.id === 'gm-15821-2016');
  const { html } = build();
  for (const { source, page, section } of claim.evidence) {
    assert.equal(source, 'gm-clamp');
    assert.match(html, new RegExp('href="' + gm.url.replaceAll('.', '\\.') + '#page=' + page + '"'));
    const locators = gm.locators.filter(locator => locator.pdfPage === page && locator.section === section);
    assert.deepEqual(locators.map(({ scope }) => [scope.make, scope.model]), [
      ['chevrolet', 'silverado'], ['gmc', 'sierra']
    ]);
    for (const { scope, dtcKeys } of locators) {
      assert.deepEqual(dtcKeys, ['obd2:P0420']);
      assert.deepEqual(scope.years, { from: 2013, to: 2013 });
      assert.equal(scope.market, 'US');
      assert.equal(scope.engine, 'l96');
      assert.equal(scope.trim, 'zw9');
      assert.match(scope.vinRule, /VIN/);
    }
  }
});

test('the generator gates page publication, scope metadata, claim evidence and related records', () => {
  const missingEvidence = structuredClone(pageSource);
  missingEvidence.sections[0].claims[0].evidence = [];
  assert.throws(() => build(missingEvidence), /expected at least 1 items/);
  const unknownSource = structuredClone(pageSource);
  unknownSource.sections[0].claims[0].evidence[0].source = 'unknown-source';
  assert.throws(() => build(unknownSource), /unknown evidence source/);
  const missingScope = structuredClone(pageSource);
  delete missingScope.sources[0].scope;
  assert.throws(() => build(missingScope), /missing scope/);
  const held = structuredClone(catalog);
  held.records.find(record => record.id === pageSource.recordId).publication = 'hold';
  assert.throws(() => build(pageSource, held), /expected an unambiguous published record/);
  const superseded = structuredClone(catalog);
  superseded.sources.find(source => source.id === 'honda-catalyst-notice-2021').supersededBy = 'other';
  assert.throws(() => build(pageSource, superseded), /invalid source metadata/);
  const noRelated = { ...pageSource, additionalRelatedRecordIds: ['obd2-p1234'] };
  assert.throws(() => build(noRelated), /expected an unambiguous published record/);
});

test('editorial definition wording still requires a current canonical definition source', () => {
  const lean = structuredClone(sourceFor('P0171'));
  lean.definitionClaim.evidence = lean.definitionClaim.evidence.filter(({ source }) => source !== 'ford-monitor');
  assert.throws(() => buildReferencePages(catalog, [lean], diagnostics), /definition claim must cite a current canonical definition source/);
});

test('the generator escapes editorial text and rejects unsafe external evidence URLs', () => {
  const changed = structuredClone(pageSource);
  changed.sections[0].claims[0].text = '<img src=x onerror=alert(1)>';
  const page = build(changed);
  assert.match(page.html, /&lt;img/);
  assert.doesNotMatch(page.html, /<img src=x/);
  changed.sources[1].url = 'https://user@unsafe.example/secret.pdf';
  assert.throws(() => build(changed), /expected a direct HTTPS document URL/);
});
