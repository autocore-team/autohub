(() => {
  const ui = {
    en: {
      heading: 'Decode a fault code', input: 'Search by code or description', search: 'Search', clear: 'Clear',
      placeholder: 'Search by code or description…',
      empty: 'Enter a fault code to start.', invalid: 'Enter a five-character OBD-II code, such as P0301.',
      missing: 'This code is not in the D3 Orient database.', ambiguous: 'This code matches more than one entry. Check the diagnostic system reported by your scan tool.',
      found: 'Result for', unavailable: 'The fault code database could not be loaded.',
      category: 'Category', powertrain: 'Powertrain', body: 'Body', chassis: 'Chassis', network: 'Network',
      sources: 'Source', checked: 'Checked', related: 'Related codes', page: 'p.',
      saeDefinition: 'SAE definition', copyHost: 'Copy hosted by {host}',
      full: 'Full confirmation', partial: 'Partial confirmation',
      interpretationTitle: 'Vehicle-specific interpretation',
      interpretation: 'Some manufacturers use different definitions for this code. Check the vehicle model, model year, reporting control module and complete fault code before diagnosis.',
      reminderTitle: 'Check before you replace',
      reminder: 'A fault code identifies a detected condition. It does not necessarily mean that a particular component needs to be replaced.',
      copy: 'Copy link', copied: 'Link copied.', copyManual: 'Select and copy this link.',
      english: 'Available in English.', reference: '{code} diagnostic guide',
      illustration: 'Illustration only. The pictured part may not be the cause.',
      database: 'OBD-II Trouble Code Database', browse: 'Browse all codes', browseTotal: 'Browse all {total} codes',
      code: 'Code', description: 'Description', details: 'Details', view: 'View', guide: 'Full guide',
      all: 'All categories', available: '{total} codes', range: '{first}–{last} of {total} results',
      none: 'No matching codes.', pageCount: '{page} of {pages}', previous: 'Previous', next: 'Next',
      loading: 'Loading codes…', loadingCard: 'Loading code details…', retry: 'Retry',
      unavailableCard: 'The details for this code could not be loaded.'
    },
    es: {
      heading: 'Descifra un código de avería', input: 'Buscar por código o descripción', search: 'Buscar', clear: 'Borrar',
      placeholder: 'Buscar por código o descripción…',
      empty: 'Introduce un código de avería para empezar.', invalid: 'Introduce un código OBD-II de cinco caracteres, como P0301.',
      missing: 'Este código no figura en la base de datos de D3 Orient.', ambiguous: 'Hay más de una entrada para este código. Comprueba qué sistema de diagnóstico indica tu escáner.',
      found: 'Resultado para', unavailable: 'No se pudo cargar la base de datos de códigos de avería.',
      category: 'Categoría', powertrain: 'Tren motriz', body: 'Carrocería', chassis: 'Chasis', network: 'Red',
      sources: 'Fuente', checked: 'Fecha de verificación', related: 'Códigos relacionados', page: 'pág.',
      saeDefinition: 'Definición SAE', copyHost: 'Copia alojada en {host}',
      full: 'Confirmación completa', partial: 'Confirmación parcial',
      interpretationTitle: 'Interpretación según el vehículo',
      interpretation: 'Algunos fabricantes usan otras definiciones para este código. Antes de diagnosticar, comprueba el modelo, el año del modelo, la unidad de control que registró el fallo y el código de avería completo.',
      reminderTitle: 'Comprueba antes de sustituir',
      reminder: 'Un código de avería indica una condición detectada. No significa necesariamente que haya que sustituir un componente concreto.',
      copy: 'Copiar enlace', copied: 'Enlace copiado.', copyManual: 'Selecciona y copia este enlace.',
      english: 'Disponible en inglés.', reference: 'Guía de diagnóstico de {code}',
      illustration: 'Imagen ilustrativa. La pieza mostrada puede no ser la causa.',
      database: 'Base de códigos de avería OBD-II', browse: 'Ver todos los códigos', browseTotal: 'Ver los {total} códigos',
      code: 'Código', description: 'Descripción', details: 'Detalles', view: 'Ver', guide: 'Guía completa',
      all: 'Todas las categorías', available: '{total} códigos', range: '{first}–{last} de {total} resultados',
      none: 'No hay códigos que coincidan.', pageCount: '{page} de {pages}', previous: 'Anterior', next: 'Siguiente',
      loading: 'Cargando códigos…', loadingCard: 'Cargando los detalles del código…', retry: 'Reintentar',
      unavailableCard: 'No se pudieron cargar los detalles de este código.'
    },
    fr: {
      heading: 'Décodez un code défaut', input: 'Rechercher par code ou description', search: 'Rechercher', clear: 'Effacer',
      placeholder: 'Chercher par code ou description…',
      empty: 'Saisissez un code défaut pour commencer.', invalid: 'Saisissez un code OBD-II à cinq caractères, par exemple P0301.',
      missing: 'Ce code ne figure pas dans la base de données de D3 Orient.', ambiguous: 'Ce code correspond à plusieurs entrées. Vérifiez le système de diagnostic indiqué par votre appareil.',
      found: 'Résultat pour', unavailable: 'Impossible de charger la base de données des codes défauts.',
      category: 'Catégorie', powertrain: 'Groupe motopropulseur', body: 'Carrosserie', chassis: 'Châssis', network: 'Réseau',
      sources: 'Source', checked: 'Vérifié le', related: 'Codes associés', page: 'p.',
      saeDefinition: 'Définition SAE', copyHost: 'Copie hébergée par {host}',
      full: 'Confirmation complète', partial: 'Confirmation partielle',
      interpretationTitle: 'Interprétation propre au véhicule',
      interpretation: 'Certains constructeurs emploient des définitions différentes pour ce code. Avant tout diagnostic, vérifiez le modèle, l’année-modèle, le calculateur qui a signalé le défaut et le code défaut complet.',
      reminderTitle: 'Vérifiez avant de remplacer',
      reminder: 'Un code défaut indique une anomalie détectée. Il ne signifie pas nécessairement qu’un composant précis doit être remplacé.',
      copy: 'Copier le lien', copied: 'Lien copié.', copyManual: 'Sélectionnez et copiez ce lien.',
      english: 'Disponible en anglais.', reference: 'Guide de diagnostic du code {code}',
      illustration: 'Image illustrative. La pièce représentée n’est pas nécessairement en cause.',
      database: 'Base de codes défaut OBD-II', browse: 'Voir tous les codes', browseTotal: 'Voir les {total} codes',
      code: 'Code', description: 'Description', details: 'Détails', view: 'Voir', guide: 'Guide complet',
      all: 'Toutes les catégories', available: '{total} codes', range: '{first}–{last} sur {total} résultats',
      none: 'Aucun code correspondant.', pageCount: '{page} sur {pages}', previous: 'Précédent', next: 'Suivant',
      loading: 'Chargement des codes…', loadingCard: 'Chargement des détails du code…', retry: 'Réessayer',
      unavailableCard: 'Les détails de ce code n’ont pas pu être chargés.'
    },
    de: {
      heading: 'Fehlercode entschlüsseln', input: 'Nach Code oder Beschreibung suchen', search: 'Suchen', clear: 'Löschen',
      placeholder: 'Code oder Beschreibung suchen…',
      empty: 'Geben Sie zunächst einen Fehlercode ein.', invalid: 'Geben Sie einen fünfstelligen OBD-II-Code ein, zum Beispiel P0301.',
      missing: 'Dieser Code ist in der Datenbank von D3 Orient nicht enthalten.', ambiguous: 'Zu diesem Code gibt es mehrere Einträge. Prüfen Sie, welches Diagnosesystem Ihr Lesegerät anzeigt.',
      found: 'Ergebnis für', unavailable: 'Die Fehlercode-Datenbank konnte nicht geladen werden.',
      category: 'Kategorie', powertrain: 'Antriebsstrang', body: 'Karosserie', chassis: 'Fahrwerk', network: 'Netzwerk',
      sources: 'Quelle', checked: 'Geprüft am', related: 'Verwandte Codes', page: 'S.',
      saeDefinition: 'SAE-Definition', copyHost: 'Kopie bereitgestellt von {host}',
      full: 'Vollständig bestätigt', partial: 'Teilweise bestätigt',
      interpretationTitle: 'Fahrzeugspezifische Auslegung',
      interpretation: 'Einige Hersteller verwenden für diesen Code andere Definitionen. Prüfen Sie vor der Diagnose das Fahrzeugmodell, das Modelljahr, das meldende Steuergerät und den vollständigen Fehlercode.',
      reminderTitle: 'Vor dem Austausch prüfen',
      reminder: 'Ein Fehlercode weist auf einen erkannten Zustand hin. Er bedeutet nicht zwangsläufig, dass ein bestimmtes Bauteil ausgetauscht werden muss.',
      copy: 'Link kopieren', copied: 'Link kopiert.', copyManual: 'Markieren und kopieren Sie diesen Link.',
      english: 'Auf Englisch verfügbar.', reference: 'Diagnoseleitfaden für {code}',
      illustration: 'Abbildung zur Veranschaulichung. Das gezeigte Bauteil ist möglicherweise nicht die Ursache.',
      database: 'Datenbank für OBD-II-Fehlercodes', browse: 'Alle Codes ansehen', browseTotal: 'Alle {total} Codes ansehen',
      code: 'Code', description: 'Beschreibung', details: 'Details', view: 'Ansehen', guide: 'Leitfaden',
      all: 'Alle Kategorien', available: '{total} Codes', range: '{first}–{last} von {total} Ergebnissen',
      none: 'Keine passenden Codes gefunden.', pageCount: '{page} von {pages}', previous: 'Zurück', next: 'Weiter',
      loading: 'Codes werden geladen…', loadingCard: 'Codedetails werden geladen…', retry: 'Erneut versuchen',
      unavailableCard: 'Die Details zu diesem Code konnten nicht geladen werden.'
    }
  };

  const get = id => document.getElementById('dtc-' + id);
  const input = get('query');
  const status = get('status');
  const result = get('result');
  const related = get('related');
  const category = get('filter-category');
  const catalog = get('catalog');
  const guides = new Map([...document.querySelectorAll('[data-dtc-reference]')]
    .map(link => [link.dataset.dtcReference, link]));
  const featuredLabels = document.querySelectorAll('[data-dtc-featured]');
  const resultReferenceLink = get('result-reference-link');
  const resultFigure = get('result-figure');
  const resultImage = get('result-image');
  const copyStatus = get('copy-status');
  const copyField = get('copy-field');
  const manifest = window.D3_DTC_MANIFEST;
  const requests = new Map();
  const categories = { P: 'powertrain', B: 'body', C: 'chassis', U: 'network' };
  const pageSize = 20;
  let activeQuery = null;
  let activeCode = null;
  let cardRevision = 0;
  let listRevision = 0;
  let catalogLanguage;
  let page = 0;
  let ascending = true;

  const normalizeCode = query => query.trim().toUpperCase();
  const normalizeText = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ß', 'ss');
  const valid = code => /^[PBCU][0-3][0-9A-F]{3}$/.test(code);
  const shortCode = code => /^[0-3][0-9A-F]{3}$/.test(code);
  const language = () => Object.hasOwn(ui, document.documentElement.lang) ? document.documentElement.lang : 'en';
  const format = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => values[key]);

  function load(path, decode) {
    if (!path) return Promise.reject(new Error('Missing DTC data path'));
    if (!requests.has(path)) {
      requests.set(path, fetch(path).then(response => {
        if (!response.ok) throw new Error('DTC data request failed: ' + response.status);
        return response.json();
      }).then(decode).catch(error => {
        requests.delete(path);
        throw error;
      }));
    }
    return requests.get(path);
  }

  function loadList(lang) {
    return load(manifest?.languages[lang]?.list, data => {
      if (!Array.isArray(data) || data.length !== manifest.total) throw new Error('Invalid DTC list');
      const byCode = new Map();
      const rows = data.map(([code, title, textLang = lang]) => {
        const row = { code, title, textLang, name: normalizeText(title) };
        byCode.set(code, byCode.has(code) ? null : row);
        return row;
      });
      return { rows, byCode, availableCategories: new Set(rows.map(({ code }) => code[0])) };
    });
  }

  function loadCards(lang, code) {
    const shard = manifest.lastCodes.findIndex(lastCode => code <= lastCode);
    return load(manifest.languages[lang].cards[shard], ({ sources, cards }) => ({
      sources, byCode: new Map(cards.map(card => [card[0], card]))
    }));
  }

  function resultUrl(code) {
    const url = new URL(window.location.href);
    url.searchParams.set('dtc', code);
    url.searchParams.set('lang', language());
    url.hash = 'dtc';
    return url;
  }

  function emptyUrl() {
    const url = new URL(window.location.href);
    url.searchParams.delete('dtc');
    if (url.hash === '#dtc') url.hash = '';
    return url;
  }

  function writeUrl(url) {
    if (url.href !== window.location.href) window.history.pushState(null, '', url);
  }

  function addLink(list, label, href) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.textContent = label;
    link.href = href;
    item.append(link);
    list.append(item);
    return link;
  }

  function translate(lang) {
    const t = ui[lang];
    for (const element of document.querySelectorAll('[data-dtc-text]')) {
      element.textContent = t[element.dataset.dtcText];
    }
    for (const element of document.querySelectorAll('[data-dtc-label]')) {
      element.setAttribute('aria-label', t[element.dataset.dtcLabel]);
    }
    input.placeholder = t.placeholder;
    if (Number.isInteger(manifest?.total)) {
      get('browse-label').textContent = format(t.browseTotal, { total: new Intl.NumberFormat(lang).format(manifest.total) });
    }
    for (const link of guides.values()) {
      const url = new URL(link.href, window.location.href);
      if (lang === 'en') url.searchParams.delete('lang');
      else url.searchParams.set('lang', lang);
      link.href = url.href;
      link.querySelector('.dtc-language-badge').hidden = lang === 'en';
    }
    copyField.setAttribute('aria-label', t.copyManual);
  }

  function renderCategories(available, t) {
    const selected = category.value;
    category.replaceChildren();
    for (const key of ['', ...Object.keys(categories).filter(key => available.has(key))]) {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = key ? key + ' · ' + t[categories[key]] : t.all;
      category.append(option);
    }
    category.value = available.has(selected) ? selected : '';
  }

  function cardLink(code, text, className, t) {
    const link = document.createElement('a');
    link.href = resultUrl(code).href;
    link.dataset.dtcCode = code;
    link.className = className;
    link.textContent = text;
    link.setAttribute('aria-label', t.view + ' ' + code);
    return link;
  }

  function catalogRow(row, lang) {
    const { code, title, textLang } = row;
    const t = ui[lang];
    const tr = document.createElement('tr');
    const heading = document.createElement('th');
    heading.setAttribute('scope', 'row');
    heading.append(cardLink(code, code, 'dtc-code-link', t));
    const description = document.createElement('td');
    description.lang = textLang;
    description.textContent = title;
    const details = document.createElement('td');
    if (guides.has(code)) {
      const link = document.createElement('a');
      link.href = guides.get(code).href;
      link.className = 'dtc-guide-link';
      link.setAttribute('aria-label', t.guide + ' · ' + code + (lang === 'en' ? '' : '. ' + t.english));
      const label = document.createElement('span');
      label.className = 'dtc-guide-badge';
      label.textContent = t.guide;
      link.append(label);
      if (lang !== 'en') {
        const badge = document.createElement('span');
        badge.className = 'dtc-language-badge';
        badge.textContent = 'EN';
        link.append(badge);
      }
      details.append(link);
    } else {
      details.append(cardLink(code, t.view, 'dtc-view-link', t));
    }
    tr.append(heading, description, details);
    return tr;
  }

  function hideCatalogRows() {
    get('table').hidden = true;
    get('pagination').hidden = true;
    get('rows').replaceChildren();
  }

  async function renderCatalog() {
    const started = ++listRevision;
    const lang = language();
    const t = ui[lang];
    if (catalogLanguage !== lang) {
      hideCatalogRows();
      get('filters').hidden = true;
      get('total').textContent = '';
      get('count').textContent = t.loading;
    }
    get('retry-list').hidden = true;
    let data;
    try {
      data = await loadList(lang);
    } catch {
      if (started !== listRevision) return;
      hideCatalogRows();
      get('retry-list').hidden = false;
      get('count').textContent = t.unavailable;
      return;
    }
    if (started !== listRevision) return;
    if (catalogLanguage !== lang) {
      renderCategories(data.availableCategories, t);
      catalogLanguage = lang;
    }
    get('filters').hidden = data.availableCategories.size < 2;
    for (const label of featuredLabels) {
      const row = data.byCode.get(label.dataset.dtcFeatured);
      if (!row) continue;
      label.textContent = row.title;
      label.lang = row.textLang;
    }
    // Match the DEF acronym as a word. Keep accented French queries such as « déf » partial.
    const terms = input.value.trim().split(/\s+/).filter(Boolean).map(term => ({
      text: normalizeText(term), isDef: /^def$/i.test(term)
    }));
    const rows = data.rows.filter(({ code, name }) => {
      const prefix = code.toLowerCase();
      return (!category.value || code.startsWith(category.value)) &&
        terms.every(({ text, isDef }) => prefix.startsWith(text) || prefix.slice(1).startsWith(text) ||
          (isDef ? /\bdef\b/.test(name) : name.includes(text)));
    });
    if (!ascending) rows.reverse();
    const pages = Math.ceil(rows.length / pageSize);
    page = Math.min(page, Math.max(0, pages - 1));
    const first = page * pageSize;
    const last = Math.min(first + pageSize, rows.length);
    const number = new Intl.NumberFormat(lang);
    get('total').textContent = format(t.available, { total: number.format(data.rows.length) });
    get('count').textContent = rows.length ? format(t.range, {
      first: number.format(first + 1), last: number.format(last), total: number.format(rows.length)
    }) : t.none;
    get('code-sort').setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    get('sort-arrow').textContent = ascending ? '↑' : '↓';
    get('rows').replaceChildren(...rows.slice(first, last).map(row => catalogRow(row, lang)));
    get('table').hidden = !rows.length;
    get('pagination').hidden = pages <= 1;
    get('previous').disabled = page === 0;
    get('next').disabled = page + 1 >= pages;
    get('page').textContent = format(t.pageCount, { page: number.format(page + 1), pages: number.format(pages) });
  }

  function clearCard() {
    cardRevision += 1;
    activeCode = null;
    result.hidden = true;
    status.textContent = '';
    get('retry-card').hidden = true;
    copyStatus.textContent = '';
    copyField.hidden = true;
    copyField.value = '';
    get('result-reference').hidden = true;
    resultFigure.hidden = true;
    resultImage.removeAttribute('src');
    get('sae-definition').hidden = true;
    get('vehicle-interpretation').hidden = true;
    resultReferenceLink.removeAttribute('href');
    get('result-reference-label').textContent = '';
    for (const id of ['code', 'name', 'category', 'explanation', 'checked']) get(id).textContent = '';
    get('checked').removeAttribute('datetime');
    get('sources').replaceChildren();
    related.replaceChildren();
    get('related-section').hidden = true;
    input.removeAttribute('aria-invalid');
  }

  async function renderCard(focusCard = false) {
    clearCard();
    if (activeQuery === null) return;
    const started = cardRevision;
    const lang = language();
    const t = ui[lang];
    const query = activeQuery;
    if (!valid(query) && !shortCode(query)) {
      status.textContent = query ? t.invalid : t.empty;
      input.setAttribute('aria-invalid', 'true');
      return;
    }

    status.textContent = t.loadingCard;
    try {
      const { byCode } = await loadList(lang);
      if (started !== cardRevision) return;
      let code = query;
      if (shortCode(query)) {
        const matches = [...byCode.keys()].filter(candidate => candidate.slice(1) === query);
        if (matches.length !== 1) {
          status.textContent = matches.length ? t.ambiguous : t.missing;
          return;
        }
        code = matches[0];
      }
      const row = byCode.get(code);
      if (!row) {
        status.textContent = row === null ? t.ambiguous : t.missing;
        return;
      }
      if (code !== query) {
        activeQuery = code;
        input.value = code;
        writeUrl(resultUrl(code));
        renderCatalog();
      }
      const shard = await loadCards(lang, code);
      if (started !== cardRevision) return;
      const [, explanation, checkedOn, relatedCodes, references, saeDefinition] = shard.byCode.get(code);
      const links = references.map(([id, locator, confirmation]) => {
        const [label, href, copyHost] = shard.sources[id];
        const url = new URL(href);
        if (typeof locator === 'number') url.hash = 'page=' + locator;
        const citation = [label, typeof locator === 'number' ? t.page + ' ' + locator : locator];
        if (confirmation) citation.push(t[confirmation]);
        if (copyHost) citation.push(format(t.copyHost, { host: copyHost }));
        return [citation.join(' · '), url.href];
      });
      const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' })
        .format(new Date(checkedOn));

      get('code').textContent = code;
      get('name').textContent = row.title;
      get('name').lang = row.textLang;
      get('category').textContent = t.category + ' · ' + t[categories[code[0]]];
      get('sae-definition').hidden = !saeDefinition;
      get('vehicle-interpretation').hidden = code[0] !== 'C';
      get('explanation').textContent = explanation;
      get('explanation').lang = row.textLang;
      get('checked').dateTime = checkedOn;
      get('checked').textContent = date;
      get('result-reference-badge').hidden = lang === 'en';
      const guide = guides.get(code);
      if (guide) {
        resultReferenceLink.href = guide.href;
        get('result-reference-label').textContent = format(t.reference, { code });
        get('result-reference').hidden = false;
        const imageSource = guide.querySelector('img')?.src;
        if (imageSource) {
          resultImage.setAttribute('src', imageSource);
          resultFigure.hidden = false;
        }
      }
      for (const [label, url] of links) addLink(get('sources'), label, url);
      for (const relatedCode of relatedCodes) {
        const link = addLink(related, relatedCode, resultUrl(relatedCode).href);
        link.dataset.dtcCode = relatedCode;
      }
      get('related-section').hidden = !relatedCodes.length;
      activeCode = code;
      result.hidden = false;
      status.textContent = t.found + ' ' + code + (row.textLang === lang ? '.' : '. ' + t.english);
      if (focusCard) {
        get('code').focus({ preventScroll: true });
        result.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    } catch {
      if (started !== cardRevision) return;
      clearCard();
      status.textContent = t.unavailableCard;
      get('retry-card').hidden = false;
    }
  }

  function showCatalogForSearch(query) {
    const destination = get(query ? 'catalog-in-search' : 'catalog-home');
    if (catalog.parentNode !== destination) destination.append(catalog);
    if (query) catalog.open = true;
  }

  function selectCode(code, focusCard = false) {
    input.value = code;
    showCatalogForSearch(code);
    activeQuery = code;
    if (category.value && !code.startsWith(category.value)) category.value = '';
    page = 0;
    if (valid(code)) writeUrl(resultUrl(code));
    else writeUrl(emptyUrl());
    renderCatalog();
    renderCard(focusCard);
  }

  function restore() {
    const url = new URL(window.location.href);
    const query = url.searchParams.get('dtc');
    activeQuery = query === null ? null : normalizeCode(query);
    input.value = activeQuery ?? '';
    showCatalogForSearch(activeQuery);
    catalog.open = Boolean(activeQuery || url.hash === '#dtc-catalog');
    if (valid(activeQuery ?? '') && category.value && !activeQuery.startsWith(category.value)) category.value = '';
    page = 0;
    renderCatalog();
    renderCard();
  }

  input.addEventListener('input', () => {
    showCatalogForSearch(input.value.trim());
    if (activeQuery !== null && normalizeCode(input.value) !== activeQuery) {
      activeQuery = null;
      const url = new URL(window.location.href);
      if (url.searchParams.has('dtc')) {
        url.searchParams.delete('dtc');
        window.history.replaceState(window.history.state, '', url);
      }
      clearCard();
    }
    page = 0;
    renderCatalog();
  });

  get('form').addEventListener('submit', event => {
    event.preventDefault();
    catalog.open = true;
    const query = normalizeCode(input.value);
    if (!query || valid(query) || shortCode(query)) {
      selectCode(query);
      return;
    }
    activeQuery = null;
    showCatalogForSearch(query);
    writeUrl(emptyUrl());
    clearCard();
    page = 0;
    renderCatalog();
  });

  get('clear').addEventListener('click', () => {
    input.value = '';
    showCatalogForSearch('');
    catalog.open = false;
    category.value = '';
    activeQuery = null;
    page = 0;
    const url = emptyUrl();
    if (url.hash === '#dtc-catalog') url.hash = '';
    writeUrl(url);
    clearCard();
    renderCatalog();
    input.focus();
  });

  function openLink(event) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('[data-dtc-code]');
    if (!link) return;
    event.preventDefault();
    selectCode(link.dataset.dtcCode, true);
  }

  get('rows').addEventListener('click', openLink);
  get('featured').addEventListener('click', openLink);
  for (const link of document.querySelectorAll('[data-dtc-search-entry]')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      get('catalog-in-search').append(catalog);
      catalog.open = true;
      input.focus();
    });
  }
  for (const link of document.querySelectorAll('[data-dtc-browse]')) {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      catalog.open = true;
      get('catalog-summary').focus();
    });
  }
  window.addEventListener('hashchange', () => {
    if (new URL(window.location.href).hash === '#dtc-catalog') catalog.open = true;
  });
  related.addEventListener('click', openLink);
  category.addEventListener('change', () => {
    page = 0;
    renderCatalog();
  });
  get('sort').addEventListener('click', () => {
    ascending = !ascending;
    page = 0;
    renderCatalog();
  });
  function movePage(direction, button, otherButton) {
    if (button.disabled) return;
    const hadFocus = document.activeElement === button;
    page += direction;
    renderCatalog().then(() => {
      if (hadFocus && button.disabled &&
        (document.activeElement === button || document.activeElement === document.body)) otherButton.focus();
    });
  }
  get('previous').addEventListener('click', () => movePage(-1, get('previous'), get('next')));
  get('next').addEventListener('click', () => movePage(1, get('next'), get('previous')));
  get('retry-list').addEventListener('click', () => {
    renderCatalog();
    if (activeQuery !== null && !activeCode) renderCard();
  });
  get('retry-card').addEventListener('click', () => {
    renderCatalog();
    renderCard(true);
  });

  get('copy').addEventListener('click', async () => {
    if (!activeCode) return;
    const started = cardRevision;
    const url = resultUrl(activeCode).href;
    const t = ui[language()];
    try {
      await navigator.clipboard.writeText(url);
      if (started === cardRevision) copyStatus.textContent = t.copied;
    } catch {
      if (started !== cardRevision) return;
      copyStatus.textContent = t.copyManual;
      copyField.value = url;
      copyField.hidden = false;
      copyField.focus();
      copyField.select();
    }
  });

  document.addEventListener('diagnostics:language', () => {
    translate(language());
    renderCatalog();
    renderCard();
  });
  window.addEventListener('popstate', restore);
  catalog.hidden = false;
  translate(language());
  restore();
})();
