(function () {
  'use strict';

  const languages = ['en', 'es', 'fr', 'de'];
  const calculatorPath = /^\/?(?:[\w.-]+\/)*tire-calculator\.html$/;

  function isTireSize(width, profile, rim) {
    return Number.isInteger(width) && width >= 100 && width <= 400
      && Number.isInteger(profile) && profile >= 15 && profile <= 90
      && Number.isInteger(rim) && rim >= 10 && rim <= 26;
  }

  function parseTireSize(value) {
    const size = typeof value === 'string' ? value : value?.size;
    if (typeof size !== 'string') return null;
    const match = /^(\d{3})\/(\d{2})\s*Z?R(\d{2})(?:\s*\d{2,3}[A-Z])?$/i.exec(size.trim());
    if (!match) return null;
    const [width, profile, rim] = match.slice(1).map(Number);
    return isTireSize(width, profile, rim) ? { width, profile, rim } : null;
  }

  function wheelSize(widthJ, rim, et) {
    if (!Number.isFinite(widthJ) || widthJ < 3.5 || widthJ > 14
      || !Number.isInteger(rim) || rim < 10 || rim > 26) return null;
    return { widthJ, rim, et: Number.isFinite(et) && et >= -60 && et <= 80 ? et : null };
  }

  function parseWheelSize(value) {
    if (value && typeof value === 'object') {
      const { widthIn, diameterIn, offsetEt, offset } = value;
      const et = offsetEt ?? (offset?.minEt === offset?.maxEt ? offset?.minEt : null);
      return wheelSize(widthIn, diameterIn, et);
    }
    if (typeof value !== 'string') return null;
    const text = value.trim();
    const widthFirst = /^(\d+(?:\.\d+)?)J\s*[x×]\s*(\d{2})(?:\s*ET\s*([+-]?\d+))?$/i.exec(text);
    if (widthFirst) return wheelSize(Number(widthFirst[1]), Number(widthFirst[2]), Number(widthFirst[3]));
    const rimFirst = /^(\d{2})\s*[x×]\s*(\d+(?:\.\d+)?)J(?:\s*ET\s*([+-]?\d+))?$/i.exec(text);
    return rimFirst ? wheelSize(Number(rimFirst[2]), Number(rimFirst[1]), Number(rimFirst[3])) : null;
  }

  function matchWheelForTire(record, rim) {
    const wheels = (record?.wheelSizes || []).map(parseWheelSize).filter((wheel) => wheel?.rim === rim);
    return wheels.length === 1 ? wheels[0] : null;
  }

  function sizeLabel({ width, profile, rim }) {
    return `${width}/${profile} R${rim}`;
  }

  function buildTireCalcLink({ tire, wheel, basePath, lang }) {
    if (!tire || !isTireSize(tire.width, tire.profile, tire.rim)
      || typeof basePath !== 'string' || !calculatorPath.test(basePath)) return null;
    const { width, profile, rim } = tire;
    const fittedWheel = wheel?.rim === rim ? wheelSize(wheel.widthJ, wheel.rim, wheel.et) : null;
    const params = new URLSearchParams({ w1: width, p1: profile, d1: rim });
    if (fittedWheel) {
      params.set('j1', String(fittedWheel.widthJ));
      if (fittedWheel.et !== null) params.set('et1', String(fittedWheel.et));
    }
    if (languages.includes(lang)) params.set('lang', lang);
    return { href: `${basePath}?${params}`, label: sizeLabel(tire), rel: 'nofollow' };
  }

  function buildRecordLinks(record, basePath, lang, { documentedOnly = false } = {}) {
    const sources = record?.sources || [];
    const sourceIds = new Set(sources.map(({ id }) => id));
    const hasTireSource = !documentedOnly || sources.some(({ fields }) => fields?.includes('tireSizes'));
    const sizes = new Map();
    for (const value of (hasTireSource ? record?.tireSizes : []) || []) {
      const tire = parseTireSize(value);
      if (tire) sizes.set(sizeLabel(tire), { tire, pairedWheels: [] });
    }
    for (const fitment of record?.fitments || []) {
      if (documentedOnly && (!fitment.sourceRefs?.length || !fitment.sourceRefs.every((id) => sourceIds.has(id)))) continue;
      const tire = parseTireSize(fitment.tire);
      if (!tire) continue;
      const label = sizeLabel(tire);
      if (!sizes.has(label)) sizes.set(label, { tire, pairedWheels: [] });
      sizes.get(label).pairedWheels.push(fitment.wheel);
    }
    const links = [];
    for (const { tire, pairedWheels } of sizes.values()) {
      // Generated pages use only wheels explicitly paired with this tire in a sourced fitment.
      const wheelRecord = documentedOnly || pairedWheels.length ? { wheelSizes: pairedWheels } : record;
      const wheel = matchWheelForTire(wheelRecord, tire.rim);
      const link = buildTireCalcLink({ tire, wheel: documentedOnly && wheel?.et == null ? null : wheel, basePath, lang });
      if (link) links.push(link);
    }
    return links;
  }

  if (typeof window !== 'undefined') {
    window.AUTOHUB_TIRE_LINKS = { parseTireSize, parseWheelSize, matchWheelForTire, buildTireCalcLink, buildRecordLinks };
  }
})();
