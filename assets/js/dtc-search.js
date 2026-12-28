(() => {
  const ui = {
    en: {
      heading: 'Decode a fault code', input: 'Enter an OBD-II trouble code, e.g. P0301', search: 'Search', clear: 'Clear',
      empty: 'Enter a fault code to start.', invalid: 'Enter a five-character OBD-II code, such as P0301.',
      missing: 'This code is not in the D3 Orient database.', ambiguous: 'This code matches more than one entry. Check the diagnostic system reported by your scan tool.',
      found: 'Result for', unavailable: 'The fault code database could not be loaded.',
      category: 'Category', powertrain: 'Powertrain', body: 'Body', chassis: 'Chassis', network: 'Network',
      sources: 'Source', checked: 'Checked', related: 'Related codes', page: 'p.',
      reminderTitle: 'Check before you replace',
      reminder: 'A fault code identifies a detected condition. It does not necessarily mean that a particular component needs to be replaced.',
      copy: 'Copy link', copied: 'Link copied.', copyManual: 'Select and copy this link.',
      english: 'Available in English.', reference: '{code} diagnostic guide'
    },
    es: {
      heading: 'Descifra un código de avería', input: 'Introduce un código de avería OBD-II, p. ej., P0301', search: 'Buscar', clear: 'Borrar',
      empty: 'Introduce un código de avería para empezar.', invalid: 'Introduce un código OBD-II de cinco caracteres, como P0301.',
      missing: 'Este código no figura en la base de datos de D3 Orient.', ambiguous: 'Hay más de una entrada para este código. Comprueba qué sistema de diagnóstico indica tu escáner.',
      found: 'Resultado para', unavailable: 'No se pudo cargar la base de datos de códigos de avería.',
      category: 'Categoría', powertrain: 'Tren motriz', body: 'Carrocería', chassis: 'Chasis', network: 'Red',
      sources: 'Fuente', checked: 'Fecha de verificación', related: 'Códigos relacionados', page: 'pág.',
      reminderTitle: 'Comprueba antes de sustituir',
      reminder: 'Un código de avería indica una condición detectada. No significa necesariamente que haya que sustituir un componente concreto.',
      copy: 'Copiar enlace', copied: 'Enlace copiado.', copyManual: 'Selecciona y copia este enlace.',
      english: 'Disponible en inglés.', reference: 'Guía de diagnóstico de {code}'
    },
    fr: {
      heading: 'Décodez un code défaut', input: 'Saisissez un code défaut OBD-II, par ex. P0301', search: 'Rechercher', clear: 'Effacer',
      empty: 'Saisissez un code défaut pour commencer.', invalid: 'Saisissez un code OBD-II à cinq caractères, par exemple P0301.',
      missing: 'Ce code ne figure pas dans la base de données de D3 Orient.', ambiguous: 'Ce code correspond à plusieurs entrées. Vérifiez le système de diagnostic indiqué par votre appareil.',
      found: 'Résultat pour', unavailable: 'Impossible de charger la base de données des codes défauts.',
      category: 'Catégorie', powertrain: 'Groupe motopropulseur', body: 'Carrosserie', chassis: 'Châssis', network: 'Réseau',
      sources: 'Source', checked: 'Vérifié le', related: 'Codes associés', page: 'p.',
      reminderTitle: 'Vérifiez avant de remplacer',
      reminder: 'Un code défaut indique une anomalie détectée. Il ne signifie pas nécessairement qu’un composant précis doit être remplacé.',
      copy: 'Copier le lien', copied: 'Lien copié.', copyManual: 'Sélectionnez et copiez ce lien.',
      english: 'Disponible en anglais.', reference: 'Guide de diagnostic du code {code}'
    },
    de: {
      heading: 'Fehlercode entschlüsseln', input: 'OBD-II-Fehlercode eingeben, z. B. P0301', search: 'Suchen', clear: 'Löschen',
      empty: 'Geben Sie zunächst einen Fehlercode ein.', invalid: 'Geben Sie einen fünfstelligen OBD-II-Code ein, zum Beispiel P0301.',
      missing: 'Dieser Code ist in der Datenbank von D3 Orient nicht enthalten.', ambiguous: 'Zu diesem Code gibt es mehrere Einträge. Prüfen Sie, welches Diagnosesystem Ihr Lesegerät anzeigt.',
      found: 'Ergebnis für', unavailable: 'Die Fehlercode-Datenbank konnte nicht geladen werden.',
      category: 'Kategorie', powertrain: 'Antriebsstrang', body: 'Karosserie', chassis: 'Fahrwerk', network: 'Netzwerk',
      sources: 'Quelle', checked: 'Geprüft am', related: 'Verwandte Codes', page: 'S.',
      reminderTitle: 'Vor dem Austausch prüfen',
      reminder: 'Ein Fehlercode weist auf einen erkannten Zustand hin. Er bedeutet nicht zwangsläufig, dass ein bestimmtes Bauteil ausgetauscht werden muss.',
      copy: 'Link kopieren', copied: 'Link kopiert.', copyManual: 'Markieren und kopieren Sie diesen Link.',
      english: 'Auf Englisch verfügbar.', reference: 'Diagnoseleitfaden für {code}'
    }
  };

  const get = id => document.getElementById('dtc-' + id);
  const input = get('query');
  const status = get('status');
  const result = get('result');
  const related = get('related');
  const referenceLinks = [...document.querySelectorAll('[data-dtc-reference]')];
  const resultReferenceLink = get('result-reference-link');
  const copyStatus = get('copy-status');
  const copyField = get('copy-field');
  const index = window.D3_DTC_INDEX;
  let activeQuery = null;
  let activeCode = null;
  let revision = 0;

  const normalize = query => query.trim().toUpperCase();
  const valid = code => /^[PBCU][0-3][0-9A-F]{3}$/.test(code);
  const language = () => Object.hasOwn(ui, document.documentElement.lang) ? document.documentElement.lang : 'en';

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

  function render() {
    revision += 1;
    const lang = language();
    const t = ui[lang];
    for (const element of document.querySelectorAll('[data-dtc-text]')) {
      element.textContent = t[element.dataset.dtcText];
    }
    const referenceLabel = code => t.reference.replace('{code}', code);
    for (const link of referenceLinks) {
      const url = new URL(link.href, window.location.href);
      if (lang === 'en') url.searchParams.delete('lang');
      else url.searchParams.set('lang', lang);
      link.href = url.href;
      link.querySelector('[data-dtc-reference-label]').textContent = referenceLabel(link.dataset.dtcReference);
      link.querySelector('.dtc-language-badge').hidden = lang === 'en';
      link.parentElement.hidden = false;
    }
    get('result-reference-badge').hidden = lang === 'en';
    get('result-reference').hidden = true;
    resultReferenceLink.removeAttribute('href');
    get('result-reference-label').textContent = '';
    result.hidden = true;
    activeCode = null;
    status.textContent = '';
    copyStatus.textContent = '';
    copyField.hidden = true;
    copyField.value = '';
    copyField.setAttribute('aria-label', t.copyManual);
    get('code').textContent = '';
    get('name').textContent = '';
    get('category').textContent = '';
    get('explanation').textContent = '';
    get('checked').textContent = '';
    get('checked').removeAttribute('datetime');
    get('sources').replaceChildren();
    related.replaceChildren();
    get('related-section').hidden = true;
    input.removeAttribute('aria-invalid');

    if (activeQuery === null) return;
    if (!activeQuery || !valid(activeQuery)) {
      status.textContent = t[activeQuery ? 'invalid' : 'empty'];
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    if (!Array.isArray(index)) {
      status.textContent = t.unavailable;
      return;
    }
    const matches = index.filter(entry => entry.code === activeQuery);
    if (matches.length !== 1) {
      status.textContent = t[matches.length ? 'ambiguous' : 'missing'];
      return;
    }

    const record = matches[0];
    const recordLang = record.text[lang] ? lang : 'en';
    const words = record.text[recordLang];
    activeCode = record.code;
    get('code').textContent = record.code;
    get('name').textContent = words.title;
    get('name').lang = recordLang;
    get('category').textContent = t.category + ' · ' + t[record.category];
    get('explanation').textContent = words.explanation;
    get('explanation').lang = recordLang;
    const referenceLink = referenceLinks.find(link => link.dataset.dtcReference === record.code);
    if (referenceLink) {
      resultReferenceLink.href = referenceLink.href;
      get('result-reference-label').textContent = referenceLabel(record.code);
      get('result-reference').hidden = false;
      referenceLink.parentElement.hidden = true;
    }
    for (const source of record.sources) {
      const locator = source.page ? t.page + ' ' + source.page : source.section;
      addLink(get('sources'), source.label + ' · ' + locator, source.url);
    }
    const checked = get('checked');
    checked.dateTime = record.checkedOn;
    checked.textContent = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' })
      .format(new Date(record.checkedOn));
    for (const code of record.related) {
      const link = addLink(related, code, resultUrl(code).href);
      link.dataset.dtcRelated = code;
    }
    get('related-section').hidden = !record.related.length;
    result.hidden = false;
    status.textContent = t.found + ' ' + record.code + (recordLang === lang ? '.' : '. ' + t.english);
  }

  function search(query) {
    activeQuery = normalize(query);
    if (valid(activeQuery)) input.value = activeQuery;
    writeUrl(valid(activeQuery) ? resultUrl(activeQuery) : emptyUrl());
    render();
  }

  function restore() {
    const query = new URL(window.location.href).searchParams.get('dtc');
    activeQuery = query === null ? null : normalize(query);
    input.value = activeQuery ?? '';
    render();
  }

  input.addEventListener('input', () => {
    if (activeQuery === null || normalize(input.value) === activeQuery) return;
    activeQuery = null;
    const url = new URL(window.location.href);
    if (url.searchParams.has('dtc')) {
      url.searchParams.delete('dtc');
      window.history.replaceState(window.history.state, '', url);
    }
    render();
  });

  get('form').addEventListener('submit', event => {
    event.preventDefault();
    search(input.value);
  });

  get('clear').addEventListener('click', () => {
    activeQuery = null;
    input.value = '';
    writeUrl(emptyUrl());
    render();
    input.focus();
  });

  related.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('[data-dtc-related]');
    if (!link) return;
    event.preventDefault();
    search(link.dataset.dtcRelated);
    input.focus();
  });

  get('copy').addEventListener('click', async () => {
    if (!activeCode) return;
    const started = revision;
    const url = resultUrl(activeCode).href;
    const t = ui[language()];
    try {
      await navigator.clipboard.writeText(url);
      if (started === revision) copyStatus.textContent = t.copied;
    } catch {
      if (started !== revision) return;
      copyStatus.textContent = t.copyManual;
      copyField.value = url;
      copyField.hidden = false;
      copyField.focus();
      copyField.select();
    }
  });

  document.addEventListener('diagnostics:language', render);
  window.addEventListener('popstate', restore);
  restore();
})();
