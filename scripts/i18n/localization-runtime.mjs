import vm from 'node:vm';

export function localizationScript(html) {
  const script = html.match(/<script>\s*(const translations = [\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error('Missing inline localization script.');
  return script;
}

export function runPageLocalization(html, source, lang, { nodes = [], externalScripts = [] } = {}) {
  const elements = new Map();
  const element = () => ({
    value: '', innerHTML: '', textContent: '', dataset: {},
    classList: { toggle() {} }, addEventListener() {}, appendChild() {}, querySelectorAll() { return []; }
  });
  let description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
  let writesDescription = false;
  const meta = {
    get content() { return description; },
    set content(value) {
      writesDescription = true;
      description = String(value);
    },
    setAttribute(name, value) { this[name] = value; }
  };
  const document = {
    title: '', documentElement: { lang: 'en' },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    querySelector(selector) {
      return /^meta\[name\s*=\s*(["']?)description\1\]$/i.test(selector) ? meta : null;
    },
    querySelectorAll(selector) { return selector === '[data-i18n]' ? nodes : []; },
    createElement: element
  };
  const context = {
    document, URL, URLSearchParams, location: new URL(`https://d3orient.com/${source}?lang=${lang}`),
    history: { replaceState() {}, pushState() {} },
    addEventListener() {}
  };
  context.window = context;
  vm.createContext(context);
  for (const script of externalScripts) vm.runInContext(script, context, { timeout: 1000 });
  vm.runInContext(localizationScript(html), context, { timeout: 1000 });
  return { document, meta, elements, writesDescription };
}
