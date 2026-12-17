(function () {
  'use strict';

  const root = document.documentElement;
  const encoded = root.dataset.langVariants;
  if (!encoded) return;
  const variants = JSON.parse(encoded);

  function destination(language) {
    if (!Object.hasOwn(variants, language)) return null;
    const current = new URL(window.location.href);
    const target = new URL(variants[language], current);
    target.search = current.search;
    target.searchParams.delete('lang');
    target.hash = current.hash;
    return target;
  }

  const requested = new URL(window.location.href).searchParams.get('lang');
  if (requested && requested !== root.lang) {
    const target = destination(requested);
    if (target) {
      window.location.replace(target.href);
      return;
    }
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-lang]');
    if (!button) return;
    const target = destination(button.dataset.lang);
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (target.href !== window.location.href) window.location.assign(target.href);
  }, true);
})();
