(function (root) {
  'use strict';

  const API = {};
  const REGION_ALIASES = {
    usa: 'north-america',
    us: 'north-america',
    'united-states': 'north-america'
  };
  const REGION_SEARCH_ALIASES = {
    'north-america': ['north-america', 'north america', 'usa', 'us', 'united states'],
    'south-america': ['south-america', 'south america', 'argentina', 'brazil']
  };
  const SEARCH_ALIAS_REGIONS = Object.fromEntries(
    Object.entries(REGION_SEARCH_ALIASES)
      .flatMap(([region, aliases]) => aliases.map((alias) => [alias, region]))
  );

  function normalize(value) {
    return String(value || '').trim().toLowerCase();
  }

  function makerSlug(value) {
    return normalize(value)
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function pageKey(value) {
    return normalize(value).replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-').replace(/^-|-$/g, '');
  }

  function pagePathForRecord(record, manualRoutes, generatedRoutes, generatedRoutesByRecordId = {}) {
    if (Object.hasOwn(manualRoutes, record.id)) return { path: manualRoutes[record.id], localized: true };
    if (Object.hasOwn(generatedRoutesByRecordId, record.id)) {
      return { path: generatedRoutesByRecordId[record.id], localized: false };
    }
    for (const identity of identityValues(record)) {
      const key = pageKey(identity);
      if (Object.hasOwn(generatedRoutes, key)) return { path: generatedRoutes[key], localized: false };
    }
    return null;
  }

  function normalizeRegionKey(value) {
    const key = normalize(value).replace(/\s+/g, '-');
    return REGION_ALIASES[key] || key;
  }

  function primaryIdentity(record) {
    const explicit = record && record.identity;
    if (explicit && explicit.type === 'officialPublicDesignation') {
      return { type: explicit.type, value: String(explicit.value || ''), labelKey: 'officialEngineDesignation' };
    }
    if (explicit && explicit.type === 'applicationScopedSpecification') {
      return { type: explicit.type, value: String(explicit.value || ''), labelKey: 'applicationSpecificEngineSpecification' };
    }
    return {
      type: 'exactCode',
      value: String((explicit && explicit.value) || (record && record.code) || ''),
      labelKey: 'engineCodeLabel'
    };
  }

  function identityValues(record) {
    const values = [primaryIdentity(record).value, record && record.code, ...((record && record.aliases) || [])];
    return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))];
  }

  function identityDisplay(record, translate) {
    const identity = primaryIdentity(record);
    return {
      ...identity,
      label: typeof translate === 'function' ? String(translate(identity.labelKey) || '') : identity.labelKey
    };
  }

  function exactCodeKey(value) {
    const text = normalize(value);
    return /^[a-z0-9]+(?:[.\s]+[a-z0-9]+)*$/.test(text) ? text.replace(/[.\s]+/g, '') : '';
  }

  function matchesExactCode(record, query) {
    const identity = primaryIdentity(record);
    if (identity.type !== 'exactCode') return false;
    const code = exactCodeKey(query);
    return Boolean(code) && exactCodeKey(identity.value) === code;
  }

  function recordSearchParts(record) {
    const identity = primaryIdentity(record);
    return {
      identity: normalize(identity.value),
      maker: normalize(record.maker),
      family: normalize(record.family),
      aliases: (record.aliases || []).map(normalize),
      applications: (record.applications || []).map(normalize),
      region: normalize(record.regionKey).replace(/-/g, ' '),
      regionAliases: REGION_SEARCH_ALIASES[record.regionKey] || [],
      years: normalize(record.years)
    };
  }

  function searchRank(record, query) {
    const needle = normalize(query);
    if (!needle) return Number.POSITIVE_INFINITY;

    const parts = recordSearchParts(record);
    if (parts.identity === needle || matchesExactCode(record, needle)) return 0;
    if (parts.aliases.includes(needle)) return 1;
    if (parts.identity.startsWith(needle)) return 2;
    if (parts.maker === needle) return 3;
    if (parts.applications.includes(needle)) return 4;
    if (parts.aliases.some((value) => value.includes(needle))) return 5;
    if (parts.maker.includes(needle)) return 6;
    if (parts.applications.some((value) => value.includes(needle))) return 7;
    if (parts.family.includes(needle)) return 8;
    if ([parts.region, parts.years, ...parts.regionAliases].some((value) => value.includes(needle))) return 9;
    return Number.POSITIVE_INFINITY;
  }

  function searchRecords(records, query) {
    const needle = normalize(query);
    if (!needle) return [];
    const aliasRegion = SEARCH_ALIAS_REGIONS[needle];
    if (aliasRegion) return records.filter((record) => record.regionKey === aliasRegion);

    return records
      .map((record, index) => ({ record, index, rank: searchRank(record, needle) }))
      .filter((item) => Number.isFinite(item.rank))
      .sort((left, right) => left.rank - right.rank || left.index - right.index)
      .map((item) => item.record);
  }

  function makersForRegion(records, region) {
    const makers = new Map();
    records.forEach((record) => {
      if (record.regionKey !== region) return;
      const slug = makerSlug(record.maker);
      if (!makers.has(slug)) makers.set(slug, { slug, label: record.maker, count: 0 });
      makers.get(slug).count += 1;
    });
    return [...makers.values()].sort((left, right) => left.label.localeCompare(right.label));
  }

  function regionSummaries(records, regions) {
    return regions
      .map((region) => ({
        region,
        engineCount: records.filter((record) => record.regionKey === region).length,
        manufacturerCount: makersForRegion(records, region).length
      }))
      .filter((summary) => summary.engineCount > 0);
  }

  function formatRegionSummary(summary, labels) {
    return `${summary.manufacturerCount} ${labels.manufacturers} · ${summary.engineCount} ${labels.engines}`;
  }

  function enginesForMaker(records, region, maker) {
    return records.filter((record) => (
      record.regionKey === region && makerSlug(record.maker) === maker
    ));
  }

  function resolveEngine(records, requested) {
    const needle = normalize(requested);
    if (!needle) return null;
    return records.find((record) => normalize(record.id) === needle)
      || records.find((record) => normalize(primaryIdentity(record).value) === needle)
      || records.find((record) => (record.aliases || []).some((alias) => normalize(alias) === needle))
      || null;
  }

  function stateFromUrl(urlValue, records, regions, languages) {
    const url = urlValue instanceof URL ? urlValue : new URL(urlValue, 'https://example.test/engines.html');
    const requestedEngine = resolveEngine(records, url.searchParams.get('engine'));
    const requestedMaker = makerSlug(
      url.searchParams.get('maker')
      || url.searchParams.get('manufacturer')
      || url.searchParams.get('make')
    );
    const makerRecord = requestedMaker
      ? records.find((record) => makerSlug(record.maker) === requestedMaker)
      : null;
    const requestedRegion = normalizeRegionKey(url.searchParams.get('region'));
    let region = regions.includes(requestedRegion) ? requestedRegion : '';
    let maker = requestedMaker;

    if (requestedEngine) {
      if (!region) region = requestedEngine.regionKey;
      if (!maker) maker = makerSlug(requestedEngine.maker);
    } else if (makerRecord) {
      region = makerRecord.regionKey;
    }

    if (maker) {
      const makerIsValid = records.some((record) => (
        record.regionKey === region && makerSlug(record.maker) === maker
      ));
      if (!makerIsValid) maker = '';
    }

    const requestedLanguage = url.searchParams.get('lang');
    return {
      lang: languages.includes(requestedLanguage) ? requestedLanguage : 'en',
      query: url.searchParams.get('search') || '',
      region,
      maker,
      engine: requestedEngine ? requestedEngine.id : ''
    };
  }

  function applyStateToUrl(urlValue, state) {
    const url = urlValue instanceof URL ? new URL(urlValue.href) : new URL(urlValue, 'https://example.test/engines.html');
    const managed = {
      lang: state.lang,
      search: state.query,
      region: normalizeRegionKey(state.region),
      maker: state.maker,
      engine: state.engine
    };

    Object.entries(managed).forEach(([key, value]) => {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    });
    url.searchParams.delete('make');
    url.searchParams.delete('manufacturer');
    return url;
  }

  function navigationModel(records, regions, state) {
    return regionSummaries(records, regions).map((summary) => {
      const expanded = summary.region === state.region;
      const makers = expanded ? makersForRegion(records, summary.region) : [];
      const selectedEngines = expanded && state.maker
        ? enginesForMaker(records, summary.region, state.maker)
        : [];
      return { ...summary, expanded, makers, selectedEngines };
    });
  }

  API.normalize = normalize;
  API.makerSlug = makerSlug;
  API.pageKey = pageKey;
  API.pagePathForRecord = pagePathForRecord;
  API.normalizeRegionKey = normalizeRegionKey;
  API.primaryIdentity = primaryIdentity;
  API.identityValues = identityValues;
  API.identityDisplay = identityDisplay;
  API.matchesExactCode = matchesExactCode;
  API.searchRank = searchRank;
  API.searchRecords = searchRecords;
  API.makersForRegion = makersForRegion;
  API.regionSummaries = regionSummaries;
  API.formatRegionSummary = formatRegionSummary;
  API.enginesForMaker = enginesForMaker;
  API.resolveEngine = resolveEngine;
  API.stateFromUrl = stateFromUrl;
  API.applyStateToUrl = applyStateToUrl;
  API.navigationModel = navigationModel;

  root.D3_ENGINE_SEARCH_CORE = API;
})(window);
