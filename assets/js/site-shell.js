(function () {
  'use strict';

  const supportedLanguages = ['en', 'es', 'fr', 'de'];
  const shellTranslations = {
    en: {
      menu: 'Menu',
      navHome: 'Home',
      navTire: 'Tire Calculator',
      navPcd: 'PCD Database',
      navFuel: 'Fuel Cost',
      navDiagnostics: 'Diagnostics',
      navEngines: 'Engine Database',
      navOil: 'Oil Guide',
      navGuides: 'Guides',
      footerOil: 'Oil Guide',
      footerWheel: 'Wheel Fitment Basics',
      footerAbout: 'About',
      footerContact: 'Contact',
      footerPrivacy: 'Privacy Policy',
      footerAffiliate: 'Affiliate Disclosure',
      footerTagline: 'Practical automotive tools, technical databases and clear safety notes.',
      followFacebook: 'Follow us on Facebook',
      followYouTube: 'Follow us on YouTube',
      consentText: 'D3 Orient uses Google Analytics cookies to see which tools and links are helpful.',
      consentAccept: 'Accept',
      consentDecline: 'Decline',
      consentPrivacy: 'Privacy Policy'
    },
    es: {
      menu: 'Menú',
      navHome: 'Inicio',
      navTire: 'Calculadora de neumáticos',
      navPcd: 'Base de datos PCD',
      navFuel: 'Coste de combustible',
      navDiagnostics: 'Diagnóstico',
      navEngines: 'Base de motores',
      navOil: 'Guía de aceite',
      navGuides: 'Guías',
      footerOil: 'Guía de aceite',
      footerWheel: 'Conceptos de ajuste de llantas',
      footerAbout: 'Acerca de',
      footerContact: 'Contacto',
      footerPrivacy: 'Privacidad',
      footerAffiliate: 'Divulgación de afiliados',
      footerTagline: 'Herramientas prácticas, bases técnicas y avisos claros de seguridad para automóviles.',
      followFacebook: 'Síguenos en Facebook',
      followYouTube: 'Síguenos en YouTube',
      consentText: 'D3 Orient usa cookies de Google Analytics para ver qué herramientas y enlaces resultan útiles.',
      consentAccept: 'Aceptar',
      consentDecline: 'Rechazar',
      consentPrivacy: 'Privacidad'
    },
    fr: {
      menu: 'Menu',
      navHome: 'Accueil',
      navTire: 'Calculateur de pneus',
      navPcd: 'Base PCD',
      navFuel: 'Coût du carburant',
      navDiagnostics: 'Diagnostic',
      navEngines: 'Base moteurs',
      navOil: 'Guide des huiles',
      navGuides: 'Guides',
      footerOil: 'Guide des huiles',
      footerWheel: 'Bases de compatibilité des roues',
      footerAbout: 'À propos',
      footerContact: 'Contact',
      footerPrivacy: 'Confidentialité',
      footerAffiliate: 'Liens affiliés',
      footerTagline: 'Outils automobiles pratiques, bases techniques et consignes de sécurité claires.',
      followFacebook: 'Suivez-nous sur Facebook',
      followYouTube: 'Suivez-nous sur YouTube',
      consentText: 'D3 Orient utilise les cookies Google Analytics pour voir quels outils et liens sont utiles.',
      consentAccept: 'Accepter',
      consentDecline: 'Refuser',
      consentPrivacy: 'Confidentialité'
    },
    de: {
      menu: 'Menü',
      navHome: 'Startseite',
      navTire: 'Reifenrechner',
      navPcd: 'Lochkreis-Datenbank',
      navFuel: 'Kraftstoffkosten',
      navDiagnostics: 'Diagnose',
      navEngines: 'Motordatenbank',
      navOil: 'Öl-Ratgeber',
      navGuides: 'Ratgeber',
      footerOil: 'Öl-Ratgeber',
      footerWheel: 'Grundlagen der Radpassung',
      footerAbout: 'Über uns',
      footerContact: 'Kontakt',
      footerPrivacy: 'Datenschutz',
      footerAffiliate: 'Affiliate-Hinweis',
      footerTagline: 'Praktische Fahrzeugwerkzeuge, technische Datenbanken und klare Sicherheitshinweise.',
      followFacebook: 'Folgen Sie uns auf Facebook',
      followYouTube: 'Folgen Sie uns auf YouTube',
      consentText: 'D3 Orient nutzt Google-Analytics-Cookies, um zu sehen, welche Werkzeuge und Links hilfreich sind.',
      consentAccept: 'Akzeptieren',
      consentDecline: 'Ablehnen',
      consentPrivacy: 'Datenschutz'
    }
  };

  function languageFromUrl() {
    if (document.body?.dataset.languageMode === 'en-only') return 'en';
    const root = document.documentElement;
    if (root.dataset?.langVariants && supportedLanguages.includes(root.lang)) return root.lang;
    const requested = new URL(window.location.href).searchParams.get('lang');
    return supportedLanguages.includes(requested) ? requested : 'en';
  }

  function updateInternalLanguageLinks(language) {
    if (!supportedLanguages.includes(language)) return;
    const requestedLanguage = new URL(window.location.href).searchParams.get('lang');

    document.querySelectorAll('a[href]').forEach((link) => {
      const rawHref = link.getAttribute('href');
      if (
        !rawHref ||
        link.hasAttribute('data-no-lang') ||
        rawHref.startsWith('#') ||
        /^(?:mailto:|tel:|javascript:)/i.test(rawHref)
      ) return;

      let resolved;
      try {
        resolved = new URL(rawHref, window.location.href);
      } catch (error) {
        return;
      }

      if (
        resolved.origin !== window.location.origin ||
        !resolved.pathname.endsWith('.html')
      ) return;

      const hashIndex = rawHref.indexOf('#');
      const hash = hashIndex >= 0 ? rawHref.slice(hashIndex) : '';
      const beforeHash = hashIndex >= 0 ? rawHref.slice(0, hashIndex) : rawHref;
      const queryIndex = beforeHash.indexOf('?');
      const path = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
      const query = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';
      const params = new URLSearchParams(query);
      const linkLanguage = link.hasAttribute('data-preserve-url-lang') && supportedLanguages.includes(requestedLanguage)
        ? requestedLanguage : language;
      params.set('lang', linkLanguage);
      link.setAttribute('href', `${path}?${params.toString()}${hash}`);
    });
  }

  function translateShell(language) {
    const dictionary = shellTranslations[language] || shellTranslations.en;
    document.querySelectorAll('[data-shell-i18n]').forEach((node) => {
      const value = dictionary[node.dataset.shellI18n] || shellTranslations.en[node.dataset.shellI18n];
      if (value) node.textContent = value;
    });
    document.querySelectorAll('[data-lang]').forEach((button) => {
      button.classList.toggle('selected', button.dataset.lang === language);
    });
    updateInternalLanguageLinks(language);
  }

  document.documentElement.classList.add('site-shell-ready');

  const menu = document.getElementById('site-menu');
  const toggle = document.querySelector('.site-menu-toggle');

  function closeMenu(returnFocus) {
    if (!menu || !toggle) return;
    menu.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) toggle.focus();
  }

  if (menu && toggle) {
    toggle.addEventListener('click', () => {
      const willOpen = !menu.classList.contains('is-open');
      menu.classList.toggle('is-open', willOpen);
      toggle.setAttribute('aria-expanded', String(willOpen));
    });

    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => closeMenu(false));
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.classList.contains('is-open')) {
        closeMenu(true);
      }
    });
  }

  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => translateShell(button.dataset.lang));
  });

  function initAnalyticsAndConsent() {
    if (typeof document.createElement !== 'function' || !document.head || !document.body) return;
    const host = window.location.hostname;
    if (host !== 'd3orient.com' && host !== 'www.d3orient.com') return;

    const consentKey = 'd3orient_analytics_consent';
    const measurementId = 'G-JQS9DW4M7V';
    let storedConsent = null;
    try {
      storedConsent = window.localStorage.getItem(consentKey);
    } catch (error) {
      storedConsent = null;
    }

    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('consent', 'default', {
      analytics_storage: storedConsent === 'granted' ? 'granted' : 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    window.gtag('js', new Date());
    window.gtag('config', measurementId);

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.appendChild(script);

    if (storedConsent === 'granted' || storedConsent === 'denied') return;

    const banner = document.createElement('div');
    banner.className = 'site-consent-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Cookie consent');

    const text = document.createElement('p');
    text.setAttribute('data-shell-i18n', 'consentText');

    const privacyLink = document.createElement('a');
    privacyLink.href = '/privacy.html';
    privacyLink.setAttribute('data-shell-i18n', 'consentPrivacy');

    const actions = document.createElement('div');
    actions.className = 'site-consent-actions';

    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'site-consent-accept';
    acceptBtn.setAttribute('data-shell-i18n', 'consentAccept');

    const declineBtn = document.createElement('button');
    declineBtn.type = 'button';
    declineBtn.className = 'site-consent-decline';
    declineBtn.setAttribute('data-shell-i18n', 'consentDecline');

    function saveChoice(value) {
      try {
        window.localStorage.setItem(consentKey, value);
      } catch (error) {
        // Ignore storage errors in restricted browsing modes.
      }
      window.gtag('consent', 'update', {
        analytics_storage: value
      });
      banner.remove();
    }

    acceptBtn.addEventListener('click', () => saveChoice('granted'));
    declineBtn.addEventListener('click', () => saveChoice('denied'));

    actions.appendChild(acceptBtn);
    actions.appendChild(declineBtn);
    banner.appendChild(text);
    banner.appendChild(privacyLink);
    banner.appendChild(actions);
    document.body.appendChild(banner);
  }

  initAnalyticsAndConsent();
  translateShell(languageFromUrl());
})();
