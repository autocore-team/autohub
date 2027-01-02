import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { loadCatalog, translationFingerprint, validateCatalog } from '../../scripts/dtc/validate.mjs';
import { buildCatalogAssets, buildIndex } from '../../scripts/dtc/generate-index.mjs';

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const catalog = loadCatalog();
const index = buildIndex(catalog);
const assets = buildCatalogAssets(index);
const controller = read('assets/js/dtc-search.js');
const languages = ['en', 'es', 'fr', 'de'];
const referenceCards = [...read('diagnostics.html').matchAll(/<a class="diagnostics-guide" href="([^"]+)" data-dtc-reference="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
  .map(([, href, code, markup]) => ({ href, code, image: markup.match(/<img\b[^>]*\ssrc="([^"]+)"/)?.[1] }));

class Element extends EventTarget {
  children = [];
  dataset = {};
  attributes = new Map();
  hidden = false;
  value = '';
  textContent = '';
  append(...children) {
    for (const child of children) {
      if (child.parentNode) child.parentNode.children = child.parentNode.children.filter(item => item !== child);
      child.parentNode = this;
      this.children.push(child);
    }
  }
  replaceChildren(...children) { this.children = children; }
  setAttribute(key, value) { this.attributes.set(key, value); }
  removeAttribute(key) { this.attributes.delete(key); }
  focus() { this.focused = true; }
  select() { this.selected = true; }
  scrollIntoView(options) { this.scrollOptions = options; }
}

function open(query = '', lang = 'en', records = index, clipboardWorks = true, intercept, cards = referenceCards) {
  const files = records === index ? assets : buildCatalogAssets(records);
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const references = cards.map(({ code, href, image }) => {
    const link = get('reference-' + code);
    link.href = href;
    link.dataset.dtcReference = code;
    link.parentElement = new Element();
    link.querySelector = selector => {
      if (selector !== 'img') return get(code + selector);
      return image ? { src: new URL(image, 'https://d3orient.com/').href } : null;
    };
    return link;
  });
  const labels = ['heading', 'input', 'search', 'clear', 'copy', 'reminder'];
  const localized = labels.map(key => Object.assign(new Element(), { dataset: { dtcText: key } }));
  const searchButtons = ['search', 'clear'].map(key => Object.assign(get(key), { dataset: { dtcLabel: key } }));
  const document = Object.assign(new EventTarget(), {
    documentElement: { lang },
    getElementById: id => get(id.slice(4)),
    querySelectorAll: selector => selector === '[data-dtc-reference]' ? references
      : selector === '[data-dtc-text]' ? localized
      : selector === '[data-dtc-label]' ? searchButtons : [],
    createElement: () => new Element()
  });
  const window = Object.assign(new EventTarget(), {
    location: { href: 'https://d3orient.com/diagnostics.html?lang=' + lang + query },
    history: {
      pushState: (_state, _title, url) => { window.location.href = String(url); },
      replaceState: (_state, _title, url) => { window.location.href = String(url); }
    }
  });
  runInNewContext(files.get('js/dtc-index.js'), { window });
  const clipboard = [];
  const requests = [];
  runInNewContext(controller, {
    document, window, URL, fetch: async url => {
      const path = url.split('?')[0].replace(/^assets\//, '');
      requests.push(path);
      if (intercept) await intercept(path);
      return { ok: files.has(path), json: async () => JSON.parse(files.get(path)) };
    }, navigator: { clipboard: { writeText: async url => {
      if (!clipboardWorks) throw Error('unavailable');
      clipboard.push(url);
    } } }
  });
  return {
    get,
    requests,
    ready: () => new Promise(setImmediate),
    url: () => new URL(window.location.href),
    edit: value => {
      get('query').value = value;
      get('query').dispatchEvent(new Event('input'));
    },
    submit: value => {
      get('query').value = value;
      get('form').dispatchEvent(new Event('submit', { cancelable: true }));
    },
    language: next => {
      document.documentElement.lang = next;
      const url = new URL(window.location.href);
      url.searchParams.set('lang', next);
      window.location.href = url.href;
      document.dispatchEvent(new Event('diagnostics:language'));
    },
    pop: url => {
      window.location.href = url;
      window.dispatchEvent(new Event('popstate'));
    },
    clipboard,
    label: key => localized.find(node => node.dataset.dtcText === key).textContent
  };
}

test('published code guides preserve the search language and appear only for matching results', async () => {
  assert.ok(referenceCards.length >= 5);
  for (const lang of languages) {
    for (const { code, image } of referenceCards) {
      const codeWithoutGuide = code === 'P0430' ? 'P0101' : 'P0430';
      const cards = referenceCards.filter(card => card.code !== codeWithoutGuide);
      const page = open('&dtc=' + code + '#dtc', lang, index, true, undefined, cards);
      await page.ready();
      const target = new URL(page.get('result-reference-link').href);
      assert.equal(target.pathname, '/dtc/' + code.toLowerCase() + '.html');
      assert.equal(target.searchParams.get('lang'), lang === 'en' ? null : lang);
      assert.equal(page.get('result-reference').hidden, false);
      assert.equal(page.get('result-figure').hidden, !image);
      assert.equal(page.get('result-image').attributes.get('src'),
        image ? new URL(image, 'https://d3orient.com/').href : undefined);
      assert.equal(page.get('result-reference-badge').hidden, lang === 'en');
      assert.ok(page.get('result-reference-label').textContent.includes(code));
      page.language('de');
      await page.ready();
      assert.equal(new URL(page.get('result-reference-link').href).searchParams.get('lang'), 'de');
      page.edit(codeWithoutGuide);
      assert.equal(page.get('result-reference').hidden, true);
      assert.equal(page.get('result-figure').hidden, true);
      assert.equal(page.get('result-image').attributes.has('src'), false);
      page.submit(codeWithoutGuide);
      await page.ready();
      assert.equal(page.get('result-reference').hidden, true);
      assert.equal(page.get('result-figure').hidden, true);
      assert.equal(page.get(code + '.dtc-language-badge').hidden, false);
    }
  }
});

test('a newly generated guide card enables Full guide without an image or a search index change', async () => {
  const cards = [...referenceCards.filter(card => card.code !== 'P0430'), { code: 'P0430', href: 'dtc/p0430.html' }];
  const page = open('&dtc=P0430#dtc', 'fr', index, true, undefined, cards);
  await page.ready();
  const result = new URL(page.get('result-reference-link').href);
  assert.equal(result.pathname, '/dtc/p0430.html');
  assert.equal(result.searchParams.get('lang'), 'fr');
  assert.equal(page.get('result-reference').hidden, false);
  assert.equal(page.get('result-figure').hidden, true);
  page.edit('P0430');
  await page.ready();
  const [row] = page.get('rows').children;
  const [link] = row.children[2].children;
  assert.equal(new URL(link.href).pathname, '/dtc/p0430.html');
  assert.equal(link.children[0].textContent, 'Guide complet');
  assert.equal(link.children[1].textContent, 'EN');
});

test('the public index is reproducible and includes all 400 codes in four reviewed languages', async () => {
  assert.deepEqual(validateCatalog(catalog), []);
  assert.equal(index.length, 400);
  for (const [path, content] of assets) {
    assert.equal(read('assets/' + path).replaceAll('\r\n', '\n'), content);
  }
  for (const entry of index) {
    const chassis = entry.category === 'chassis';
    const keys = ['category', 'checkedOn', 'code', 'related', 'sources', 'text'];
    if (chassis) keys.push('saeDefinition');
    assert.deepEqual(Object.keys(entry).sort(), keys.sort());
    assert.deepEqual(Object.keys(entry.text), languages);
    assert.ok(entry.sources.every(source => new URL(source.url).protocol === 'https:'));
    for (const lang of languages) {
      const page = open('', lang);
      page.submit(entry.code);
      await page.ready();
      assert.equal(page.get('result').hidden, false);
      assert.equal(page.get('code').textContent, entry.code);
      assert.equal(page.get('name').textContent, entry.text[lang].title);
      assert.equal(page.get('explanation').textContent, entry.text[lang].explanation);
      assert.equal(page.get('sae-definition').hidden, !chassis);
      assert.equal(page.get('vehicle-interpretation').hidden, !chassis);
      assert.equal(page.get('checked').dateTime, entry.checkedOn);
      assert.equal(page.get('sources').children[0].children[0].href, entry.sources[0].url);
    }
  }
});

test('eligibility, verification, source revision and translation review independently gate the index', () => {
  const fixture = structuredClone(catalog);
  const [held, unverified, record] = ['P0300', 'P0301', 'P0302']
    .map(code => fixture.records.find(entry => entry.code === code));
  held.publication = 'hold';
  unverified.definition.verification.status = 'research';
  delete record.definition.translationReviews.fr;
  const [ref] = record.definition.evidence;
  const [sourceId, locatorId] = ref.split('#');
  const current = fixture.sources.find(source => source.id === sourceId);
  fixture.sources.push({ ...current, id: 'historical-copy', supersededBy: current.id });
  record.definition.evidence.unshift('historical-copy#' + locatorId);
  const generated = buildIndex(fixture);
  assert.ok(!generated.some(row => row.code === held.code || row.code === unverified.code));
  assert.equal(generated.find(row => row.code === record.code).text.fr, undefined);
  assert.equal(generated.find(row => row.code === record.code).sources.length, 1);
  assert.ok(!JSON.stringify(generated).includes('historical-copy'));
  delete record.definition.text.de;
  assert.ok(validateCatalog(fixture).some(message => message.includes('missing or stale translation review for de')));
});

test('a change to either reviewed text requires approval again', () => {
  const fixture = structuredClone(catalog);
  const record = fixture.records.find(row => row.code === 'P0301');
  const definition = record.definition;
  definition.text.en.explanation += ' Edited.';
  const row = () => buildIndex(fixture).find(entry => entry.code === record.code);
  assert.deepEqual(Object.keys(row().text), ['en']);
  for (const locale of ['es', 'fr', 'de']) {
    assert.ok(validateCatalog(fixture).includes(record.id + ': missing or stale translation review for ' + locale));
  }
  definition.translationReviews.fr.fingerprint = translationFingerprint(definition.text, 'fr');
  assert.deepEqual(Object.keys(row().text), ['en', 'fr']);
  definition.text.fr.title += ' modifié';
  assert.deepEqual(Object.keys(row().text), ['en']);
});

test('localized technical labels distinguish the relationships in the English definitions', () => {
  const lookup = (code, lang) => index.find(row => row.code === code).text[lang].title;
  for (const lang of languages) {
    for (const cylinder of [1, 2, 3, 4, 5, 6, 7, 8]) assert.match(lookup('P030' + cylinder, lang), new RegExp('\\b' + cylinder + '\\b'));
    for (const [code, bank] of [['P0171', 1], ['P0172', 1], ['P0174', 2], ['P0175', 2], ['P0420', 1], ['P0430', 2]]) {
      assert.match(lookup(code, lang), new RegExp('\\b' + bank + '\\b'));
    }
    assert.equal((lookup('P0133', lang).match(/\b1\b/g) ?? []).length, 2);
    const low = { en: /low/i, es: /baja/i, fr: /bas/i, de: /niedrig/i }[lang];
    const high = { en: /high/i, es: /alta/i, fr: /haut/i, de: /hoch|hohes/i }[lang];
    const lean = { en: /lean/i, es: /pobre/i, fr: /pauvre/i, de: /mager/i }[lang];
    const rich = { en: /rich/i, es: /rica/i, fr: /riche/i, de: /fett/i }[lang];
    for (const code of ['P0102', 'P0107', 'P0112', 'P0117']) assert.match(lookup(code, lang), low);
    for (const code of ['P0103', 'P0108', 'P0113', 'P0118']) assert.match(lookup(code, lang), high);
    const range = { en: /range or performance/i, es: /rango o funcionamiento/i, fr: /plage ou fonctionnement/i, de: /wertebereich oder funktion/i }[lang];
    const fault = { en: /circuit fault/i, es: /fallo en el circuito/i, fr: /défaut du circuit/i, de: /störung im stromkreis/i }[lang];
    for (const code of ['P0106', 'P0336', 'P0341']) assert.match(lookup(code, lang), range);
    for (const code of ['P0335', 'P0340']) assert.match(lookup(code, lang), fault);
    for (const code of ['P0340', 'P0341']) assert.match(lookup(code, lang), /(?:bank|banco|banc) 1/i);
    for (const code of ['P0112', 'P0113']) assert.match(lookup(code, lang), /\b1\b/);
    assert.match(lookup('P0171', lang), lean);
    assert.match(lookup('P0172', lang), rich);
    assert.match(lookup('P0174', lang), lean);
    assert.match(lookup('P0175', lang), rich);
  }
});

test('batch 3 keeps the oxygen sensor positions, monitored conditions and EVAP leak categories distinct in all locales', () => {
  const labels = {
    en: [/bank 1, sensor (\d)/i, /circuit fault/i, /low.*voltage/i, /high.*voltage/i, /no.*activity/i, /heater circuit/i, /slow.*response/i, /system fault/i, /incorrect.*purge.*flow/i, /^small leak/i, /^large leak/i, /^very small leak/i, /insufficient.*flow/i, /excessive.*flow/i],
    es: [/banco 1, sonda (\d)/i, /fallo en el circuito/i, /tensión baja/i, /tensión alta/i, /sin actividad/i, /circuito del calentador/i, /respuesta lenta/i, /fallo del sistema/i, /flujo incorrecto.*purga/i, /^fuga pequeña/i, /^fuga grande/i, /^fuga muy pequeña/i, /flujo insuficiente/i, /flujo excesivo/i],
    fr: [/banc 1, sonde (\d)/i, /défaut du circuit/i, /tension basse/i, /tension haute/i, /absence d’activité/i, /circuit de chauffage/i, /réponse lente/i, /défaut du système/i, /débit de purge incorrect/i, /^petite fuite/i, /^fuite importante/i, /^très petite fuite/i, /débit insuffisant/i, /débit excessif/i],
    de: [/bank 1, sensor (\d)/i, /störung im stromkreis/i, /niedrige signalspannung/i, /hohe signalspannung/i, /keine signalaktivität/i, /heizstromkreis/i, /verzögerte reaktion/i, /störung im kraftstoffdampf/i, /unplausibler spülstrom/i, /^kleine undichtigkeit/i, /^große undichtigkeit/i, /^sehr kleine undichtigkeit/i, /zu geringer durchfluss/i, /zu hoher durchfluss/i]
  };
  for (const lang of languages) {
    const [position, circuit, low, high, inactive, heater, slow, system, purge, small, large, verySmall, insufficient, excessive] = labels[lang];
    const entryFor = code => index.find(row => row.code === code).text[lang];
    const oxygenCodes = [
      [1, [['P0130', circuit], ['P0131', low], ['P0132', high], ['P0134', inactive], ['P0135', heater]]],
      [2, [['P0136', circuit], ['P0137', low], ['P0138', high], ['P0139', slow], ['P0140', inactive], ['P0141', heater]]]
    ];
    for (const [sensor, family] of oxygenCodes) {
      for (const [code, meaning] of family) {
        const { title, explanation } = entryFor(code);
        assert.equal(title.match(position)?.[1], String(sensor), code + " " + lang);
        assert.equal(explanation.match(position)?.[1], String(sensor), code + " " + lang);
        assert.match(title, meaning, code + " " + lang);
      }
    }
    for (const [code, meaning] of [
      ['P0401', insufficient], ['P0402', excessive], ['P0440', system], ['P0441', purge],
      ['P0442', small], ['P0455', large], ['P0456', verySmall]
    ]) assert.match(entryFor(code).title, meaning, code + " " + lang);
  }
});

test('normalizes exact queries and distinguishes empty, malformed, missing and ambiguous results', async () => {
  const page = open();
  page.submit('  p0301  ');
  await page.ready();
  assert.equal(page.get('code').textContent, 'P0301');
  assert.equal(page.url().searchParams.get('dtc'), 'P0301');
  page.submit(' ');
  assert.match(page.get('status').textContent, /start/);
  page.submit('P301');
  await page.ready();
  assert.match(page.get('count').textContent, /No matching codes/);
  assert.match(open('&dtc=P301').get('status').textContent, /five-character/);
  page.submit('P0309');
  await page.ready();
  assert.match(page.get('status').textContent, /not in the .* database/);
  assert.equal(page.get('result').hidden, true);
  assert.equal(page.get('sources').children.length, 0);
  const ambiguous = open('', 'en', [...index, index.find(row => row.code === 'P0301')]);
  ambiguous.submit('P0301');
  await ambiguous.ready();
  assert.match(ambiguous.get('status').textContent, /more than one/);
  assert.equal(ambiguous.get('result').hidden, true);
});

test('direct URL, language change, replacement, clear and history restore preserve only current data', async () => {
  const page = open('&dtc=P0301&extra=keep#dtc', 'de');
  await page.ready();
  assert.equal(page.get('name').textContent, 'Verbrennungsaussetzer in Zylinder 1');
  assert.equal(page.label('search'), 'Suchen');
  page.language('fr');
  assert.equal(page.get('name').textContent, '');
  await page.ready();
  assert.match(page.get('name').textContent, /cylindre 1/);
  const firstUrl = page.url().href;
  page.submit('P0171');
  await page.ready();
  assert.match(page.get('name').textContent, /pauvre/);
  assert.equal(page.get('sources').children.length, 1);
  assert.match(page.get('sources').children[0].children[0].href, /fordservicecontent/);
  assert.equal(page.get('related').children[0].children[0].dataset.dtcCode, 'P0174');
  page.get('copy').dispatchEvent(new Event('click'));
  await new Promise(setImmediate);
  assert.equal(new URL(page.clipboard[0]).searchParams.get('lang'), 'fr');
  assert.equal(new URL(page.clipboard[0]).searchParams.get('dtc'), 'P0171');
  page.get('clear').dispatchEvent(new Event('click'));
  assert.equal(page.get('query').value, '');
  assert.equal(page.get('result').hidden, true);
  assert.equal(page.get('name').textContent, '');
  assert.equal(page.get('related').children.length, 0);
  assert.equal(page.get('sources').children.length, 0);
  assert.equal(page.url().searchParams.has('dtc'), false);
  assert.equal(page.url().searchParams.get('extra'), 'keep');
  assert.equal(page.url().searchParams.get('lang'), 'fr');
  assert.ok(page.get('query').focused);
  page.pop(firstUrl);
  await page.ready();
  assert.equal(page.get('code').textContent, 'P0301');

  const denied = open('&dtc=P0301#dtc', 'en', index, false);
  await denied.ready();
  denied.get('copy').dispatchEvent(new Event('click'));
  await new Promise(setImmediate);
  assert.equal(denied.get('copy-field').hidden, false);
  assert.ok(denied.get('copy-field').selected);
  denied.submit('P0420');
  assert.equal(denied.get('copy-field').value, '');
  assert.equal(denied.get('copy-field').hidden, true);
});

test('editing a different normalized code clears the result and URL until the next search', async () => {
  for (const language of languages) {
    const page = open('&dtc=P0301&extra=keep#dtc', language);
    await page.ready();
    page.edit('  p0301  ');
    assert.equal(page.get('result').hidden, false);
    assert.equal(page.url().searchParams.get('dtc'), 'P0301');
    page.edit('p030');
    assert.equal(page.get('result').hidden, true);
    assert.equal(page.get('code').textContent, '');
    assert.equal(page.get('sources').children.length, 0);
    assert.equal(page.get('related').children.length, 0);
    assert.equal(page.get('status').textContent, '');
    assert.equal(page.url().searchParams.has('dtc'), false);
    assert.equal(page.url().searchParams.get('lang'), language);
    assert.equal(page.url().searchParams.get('extra'), 'keep');
    assert.equal(page.url().hash, '#dtc');
    page.edit('P0171');
    assert.equal(page.get('result').hidden, true);
    assert.equal(page.url().searchParams.has('dtc'), false);
    page.get('copy').dispatchEvent(new Event('click'));
    await new Promise(setImmediate);
    assert.deepEqual(page.clipboard, []);
    page.language(language === 'de' ? 'fr' : 'de');
    assert.equal(page.get('query').value, 'P0171');
    assert.equal(page.get('result').hidden, true);
    page.submit('P0171');
    await page.ready();
    assert.equal(page.get('result').hidden, false);
    assert.equal(page.get('code').textContent, 'P0171');
    assert.equal(page.url().searchParams.get('dtc'), 'P0171');
  }
});

const shownCodes = page => Array.from(page.get('rows').children, row => row.children[0].children[0].textContent);

test('localized row actions name their code and only guide links navigate to an article', async () => {
  const expected = {
    en: ['View', 'Full guide', 'Search by code or description…', 'Search', 'Clear'],
    es: ['Ver', 'Guía completa', 'Buscar por código o descripción…', 'Buscar', 'Borrar'],
    fr: ['Voir', 'Guide complet', 'Chercher par code ou description…', 'Rechercher', 'Effacer'],
    de: ['Ansehen', 'Leitfaden', 'Code oder Beschreibung suchen…', 'Suchen', 'Löschen']
  };
  const page = open('', 'en', index, true, undefined, referenceCards.filter(card => card.code !== 'P0101'));
  page.edit('P01');
  for (const [lang, [view, guide, placeholder, searchLabel, clearLabel]] of Object.entries(expected)) {
    page.language(lang);
    await page.ready();
    assert.equal(page.get('query').placeholder, placeholder);
    assert.equal(page.get('search').attributes.get('aria-label'), searchLabel);
    assert.equal(page.get('clear').attributes.get('aria-label'), clearLabel);
    const rows = page.get('rows');
    const airflowRow = rows.children.find(row => row.children[0].children[0].textContent === 'P0101');
    const [codeLink] = airflowRow.children[0].children;
    const [viewLink] = airflowRow.children[2].children;
    assert.equal(viewLink.textContent, view);
    assert.equal(viewLink.attributes.get('aria-label'), view + ' P0101');
    assert.equal(codeLink.attributes.get('aria-label'), view + ' P0101');
    assert.equal(viewLink.href, codeLink.href);
    assert.equal(viewLink.dataset.dtcCode, 'P0101');
    const guideRow = rows.children.find(row => row.children[0].children[0].textContent === 'P0128');
    const [guideLink] = guideRow.children[2].children;
    assert.equal(guideLink.children[0].textContent, guide);
    assert.equal(guideLink.children[0].className, 'dtc-guide-badge');
    assert.match(guideLink.attributes.get('aria-label'), /P0128/);
    assert.equal(new URL(guideLink.href).pathname, '/dtc/p0128.html');
    assert.equal(guideLink.dataset.dtcCode, undefined);
    assert.equal(guideLink.children[1]?.textContent, lang === 'en' ? undefined : 'EN');
  }
  const rows = page.get('rows');
  rows.closest = () => rows.children.find(row => row.children[0].children[0].textContent === 'P0101').children[2].children[0];
  rows.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { button: 0 }));
  await page.ready();
  assert.equal(page.get('code').textContent, 'P0101');
  assert.equal(page.get('code').focused, true);
  assert.equal(page.get('result').scrollOptions.block, 'start');
});

test('one input filters, pages and sorts the catalog without fetching cards', async () => {
  const page = open();
  await page.ready();
  assert.equal(page.get('total').textContent, '400 codes');
  assert.equal(page.get('count').textContent, '1–20 of 400 results');
  assert.equal(shownCodes(page).length, 20);
  assert.equal(page.get('filters').hidden, false);
  assert.deepEqual(page.get('filter-category').children.map(option => option.value), ['', 'P', 'C', 'U']);
  page.get('next').dispatchEvent(new Event('click'));
  await page.ready();
  assert.equal(page.get('count').textContent, '21–40 of 400 results');
  page.get('sort').dispatchEvent(new Event('click'));
  await page.ready();
  assert.equal(shownCodes(page)[0], 'U0428');
  assert.equal(page.get('code-sort').attributes.get('aria-sort'), 'descending');

  for (const [query, expected] of [['P03', 'P0368'], ['OXygen', 'P0161'], ['temperature', 'P242D'], ['coolant temperature', 'P0117'],
    ['misfire', 'P0300'], ['crankshaft', 'P0335'], ['DPF', 'P2002'], ['SCR', 'P20EE'], ['AdBlue', 'P20E8'], ['NOx', 'P229F'], ['0335', 'P0335']]) {
    page.edit(query);
    await page.ready();
    assert.ok(shownCodes(page).includes(expected), query);
    assert.equal(page.get('result').hidden, true);
  }
  assert.deepEqual(shownCodes(page), ['P0335']);
  assert.deepEqual(page.requests, ['dtc/list-en.json']);
  page.submit('0335');
  await page.ready();
  assert.equal(page.url().searchParams.get('dtc'), 'P0335');
  assert.equal(page.get('code').textContent, 'P0335');
  page.submit('P0101');
  await page.ready();
  assert.deepEqual(page.requests, ['dtc/list-en.json', 'dtc/cards-en-1.json', 'dtc/cards-en-0.json']);
});

test('DEF and AdBlue find the SCR pressure codes in every catalog language', async () => {
  for (const lang of languages) {
    const page = open('', lang);
    for (const query of ['DEF', 'def', 'AdBlue']) {
      page.edit(query);
      await page.ready();
      assert.ok(shownCodes(page).includes('P20E8'), lang + ' ' + query);
      assert.ok(shownCodes(page).includes('P20E9'), lang + ' ' + query);
    }
    if (lang === 'fr') {
      page.edit('déf');
      await page.ready();
      assert.ok(shownCodes(page).includes('P0100'));
    }
    assert.deepEqual(page.requests, ['dtc/list-' + lang + '.json']);
  }
});

test('category choices follow the catalog and Clear resets the filter and query', async () => {
  const page = open();
  await page.ready();
  const filter = page.get('filter-category');
  assert.equal(page.get('filters').hidden, false);
  assert.deepEqual(filter.children.map(option => option.value), ['', 'P', 'C', 'U']);
  filter.value = 'U';
  filter.dispatchEvent(new Event('change'));
  await page.ready();
  assert.deepEqual(shownCodes(page), index.filter(row => row.category === 'network').slice(0, 20).map(row => row.code));
  page.edit('oxygen');
  await page.ready();
  assert.equal(page.get('filters').hidden, false);
  assert.equal(page.get('table').hidden, true);
  assert.equal(page.get('count').textContent, 'No matching codes.');
  page.get('clear').dispatchEvent(new Event('click'));
  await page.ready();
  assert.equal(filter.value, '');
  assert.equal(page.get('query').value, '');
  assert.equal(page.get('count').textContent, '1–20 of 400 results');
});

test('shared numeric codes respect category filters without automatically opening a card', async () => {
  const names = {
    en: ['All categories', 'P · Powertrain', 'C · Chassis', 'U · Network'],
    es: ['Todas las categorías', 'P · Tren motriz', 'C · Chasis', 'U · Red'],
    fr: ['Toutes les catégories', 'P · Groupe motopropulseur', 'C · Châssis', 'U · Réseau'],
    de: ['Alle Kategorien', 'P · Antriebsstrang', 'C · Fahrwerk', 'U · Netzwerk']
  };
  const codesByNumber = new Map();
  for (const code of index.map(record => record.code).sort()) {
    const number = code.slice(1);
    if (!codesByNumber.has(number)) codesByNumber.set(number, []);
    codesByNumber.get(number).push(code);
  }
  assert.deepEqual(codesByNumber.get('0073'), ['C0073', 'P0073', 'U0073']);
  assert.deepEqual(codesByNumber.get('0100'), ['P0100', 'U0100']);
  const sharedNumbers = [...codesByNumber].filter(([, matches]) => matches.length > 1);

  for (const lang of languages) {
    const page = open('', lang);
    await page.ready();
    const category = page.get('filter-category');
    assert.deepEqual(category.children.map(option => option.textContent), names[lang]);
    for (const [number, matches] of sharedNumbers) {
      for (const filter of ['', 'P', 'C', 'U']) {
        category.value = filter;
        category.dispatchEvent(new Event('change'));
        page.edit(number);
        await page.ready();
        const expected = filter ? matches.filter(code => code.startsWith(filter)) : matches;
        assert.deepEqual(shownCodes(page), expected, lang + ' ' + number + ' ' + filter);
        page.submit(number);
        await page.ready();
        assert.equal(page.get('result').hidden, true);
        assert.equal(page.url().searchParams.has('dtc'), false);
      }
    }
    assert.deepEqual(page.requests, ['dtc/list-' + lang + '.json']);
    page.submit('U0100');
    await page.ready();
    assert.equal(page.get('code').textContent, 'U0100');
    assert.deepEqual(page.requests, ['dtc/list-' + lang + '.json', 'dtc/cards-' + lang + '-3.json']);
  }
});

test('slow and failed requests never show a previous card and can be retried', async () => {
  let releaseEnglish;
  const pending = new Promise(resolve => { releaseEnglish = resolve; });
  let fail = true;
  const page = open('&dtc=P0302', 'en', index, true, path => {
    if (path === 'dtc/cards-en-1.json') return pending;
    if (path === 'dtc/cards-fr-1.json' && fail) {
      fail = false;
      throw new Error('test network error');
    }
  });
  await page.ready();
  page.submit('P0301');
  page.language('fr');
  await page.ready();
  assert.equal(page.get('result').hidden, true);
  assert.equal(page.get('sources').children.length, 0);
  assert.equal(page.get('retry-card').hidden, false);
  page.get('retry-card').dispatchEvent(new Event('click'));
  await page.ready();
  assert.equal(page.get('code').textContent, 'P0301');
  assert.equal(page.get('name').lang, 'fr');
  releaseEnglish();
  await page.ready();
  assert.equal(page.get('code').textContent, 'P0301');
  assert.equal(page.get('name').lang, 'fr');
  assert.equal(page.requests.filter(path => path === 'dtc/cards-en-1.json').length, 1);
  assert.equal(page.requests.filter(path => path === 'dtc/cards-fr-1.json').length, 2);
});

test('switching back before a locale loads restores the cached category filter and rows', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const page = open('', 'en', index, true, path => {
    if (path === 'dtc/list-fr.json') return pending;
  });
  await page.ready();
  page.language('fr');
  assert.equal(page.get('filters').hidden, true);
  page.language('en');
  await page.ready();
  release();
  await page.ready();
  assert.equal(page.get('filters').hidden, false);
  assert.equal(page.get('rows').children[0].children[1].lang, 'en');
  assert.deepEqual(page.requests, ['dtc/list-en.json', 'dtc/list-fr.json']);
});

test('catalog assets shard 5000+ cards without putting explanations or sources in list indexes', () => {
  const example = index.find(row => row.category === 'powertrain' && row.sources.length === 1);
  const records = Array.from({ length: 5001 }, (_, i) => ({
    ...example, code: 'P' + i.toString(16).toUpperCase().padStart(4, '0')
  }));
  const files = buildCatalogAssets(records);
  const context = { window: {} };
  runInNewContext(files.get('js/dtc-index.js'), context);
  const manifest = context.window.D3_DTC_MANIFEST;
  const load = url => JSON.parse(files.get(url.split('?')[0].replace(/^assets\//, '')));
  assert.equal(manifest.total, 5001);
  assert.equal(manifest.lastCodes.length, 51);
  const { list, cards } = manifest.languages.en;
  assert.equal(load(list).length, 5001);
  assert.deepEqual(load(list)[0], ['P0000', example.text.en.title]);
  assert.equal(load(cards[0]).cards.length, 100);
  assert.equal(load(cards.at(-1)).cards.length, 1);
  assert.equal(load(cards[0]).sources.length, 1);
  assert.ok(cards.every(url => /\?v=[a-f0-9]{16}$/.test(url)));
});

test('Diagnostics retains finder, catalog and versioned scripts alongside the accessible DTC form', () => {
  const html = read('diagnostics.html');
  for (const id of ['vehicleMake', 'vehicleModel', 'vehicleYear', 'vehicleTask', 'vehicleModule', 'softwareSearch']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /vehicleFindButton\.addEventListener\('click', renderVehicleResult\)/);
  assert.match(html, /searchInput\.addEventListener\('input', applyFilters\)/);
  assert.match(html, /<label for="dtc-query"/);
  assert.match(html, /id="dtc-status" role="status"/);
  assert.match(html, /<details[^>]+id="dtc-catalog"/);
  assert.match(html, /<table[^>]+aria-labelledby="dtc-catalog-title"/);
  assert.match(html, /href="#software-catalog"[\s\S]*id="software-catalog"/);
  assert.match(html, /dtc-search\.css\?v=\d+-\d+"/);
  assert.match(html, /dtc-index\.js\?v=\d+-\d+" defer/);
  assert.match(html, /dtc-search\.js\?v=\d+-\d+" defer/);
});

test('Diagnostics opens the same catalog beside the search and returns it to the featured section on Clear', async () => {
  const page = open();
  await page.ready();
  const catalog = page.get('catalog');
  assert.equal(catalog.parentNode, page.get('catalog-home'));
  page.edit('P03');
  await page.ready();
  assert.equal(catalog.parentNode, page.get('catalog-in-search'));
  assert.equal(catalog.open, true);
  page.get('clear').dispatchEvent(new Event('click'));
  await page.ready();
  assert.equal(catalog.parentNode, page.get('catalog-home'));
  assert.equal(catalog.open, false);
  assert.deepEqual(page.requests, ['dtc/list-en.json']);
});
