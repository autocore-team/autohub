import { ROOT_DIR, REGIONS, loadBrowserGlobal, readText } from './lib.mjs';
import path from 'node:path';

const corePath = path.join(ROOT_DIR, 'assets/js/engine-search-core.js');
export const searchCore = loadBrowserGlobal(readText(corePath), corePath).window.D3_ENGINE_SEARCH_CORE;
const { makerSlug, pageKey, primaryIdentity, identityValues } = searchCore;
export const enginePathPattern = /^engines\/[a-z0-9]+(?:-[a-z0-9]+)*\.html$/;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const nonBlank = (value) => typeof value === 'string' && value.trim().length > 0;
const compareText = (a, b) => a < b ? -1 : Number(a > b);

export function loadEnginePageConfig() {
  const config = JSON.parse(readText(path.join(ROOT_DIR, 'data/engines/pages.config.json')));
  if (config.schemaVersion !== 1 || !Number.isSafeInteger(config.batch) || config.batch < 1
    || !Number.isSafeInteger(config.maxPages) || config.maxPages < 1
    || !Array.isArray(config.regionOrder) || config.regionOrder.length !== REGIONS.length
    || !REGIONS.every((region) => config.regionOrder.includes(region))
    || !Array.isArray(config.makerPriority) || !config.makerPriority.every((slug) => slugPattern.test(slug))
    || new Set(config.makerPriority).size !== config.makerPriority.length
    || !Array.isArray(config.manualPages) || !config.manualPages.every(({ path, recordId }) => enginePathPattern.test(path) && slugPattern.test(recordId))
    || new Set(config.manualPages.map(({ path }) => path)).size !== config.manualPages.length
    || new Set(config.manualPages.map(({ recordId }) => recordId)).size !== config.manualPages.length) {
    throw new Error('Invalid engine page configuration.');
  }
  return config;
}

export function referencedSources(record) {
  const verification = record.verification;
  const byId = new Map((verification?.sources || []).map((source) => [source.id, source]));
  return (verification?.sourceRefs || []).map((id) => byId.get(id));
}

export function publicationIssue(record) {
  const verification = record.verification;
  if (verification?.status !== 'verified') return `status: ${verification?.status ?? 'missing'}`;
  const identity = record.identity;
  const validIdentity = !identity ? nonBlank(record.code)
    : identity.type === 'exactCode' ? nonBlank(record.code) && identity.value === record.code
      : identity.type === 'officialPublicDesignation' && nonBlank(identity.value)
        && identity.review && typeof identity.review === 'object' && !Array.isArray(identity.review);
  if (!validIdentity) return 'identity outside batch policy';
  const scope = verification.scope;
  if (!Array.isArray(record.applications) || !record.applications.length || !record.applications.every(nonBlank)
    || !Array.isArray(scope?.applications) || scope.applications.length !== record.applications.length
    || !record.applications.every((application) => scope.applications.includes(application))
    || !Number.isInteger(scope.years?.from) || !Number.isInteger(scope.years?.to) || scope.years.from > scope.years.to
    || !Array.isArray(scope.markets) || !scope.markets.length || !scope.markets.every(nonBlank)) {
    return 'missing explicit application scope';
  }
  if (!nonBlank(record.displacement) || !nonBlank(record.fuelKey)) return 'missing displacement or fuel';
  if (!['powerKw', 'torqueNm'].every((field) => {
    const range = record.performance?.[field];
    return Number.isFinite(range?.min) && Number.isFinite(range?.max);
  })) return 'missing power or torque';
  const sources = referencedSources(record);
  if (!sources.length || sources.some((source) => !source || !nonBlank(source.url) || !nonBlank(source.title))) {
    return 'missing or unresolved source references';
  }
  return null;
}

export function enginePageMaker(record) {
  const maker = record.maker || [...(record.applications || [])].map((item) => item?.maker).filter(nonBlank).sort(compareText)[0];
  return { name: maker, slug: makerSlug(maker) };
}

function stemFor(record) {
  const { slug } = enginePageMaker(record);
  const identity = pageKey(primaryIdentity(record).value);
  if (!slugPattern.test(slug) || !slugPattern.test(identity)) throw new Error(`Invalid engine page slug for ${record.id}.`);
  return { slug, identity, stem: `engines/${slug}-${identity}` };
}

function pathCounts(entries) {
  const counts = new Map();
  for (const { stem } of entries) counts.set(stem, (counts.get(stem) ?? 0) + 1);
  return counts;
}

export function resolvePagePaths(entries, reservedPaths) {
  if (new Set(entries.map(({ record }) => record.id)).size !== entries.length) {
    throw new Error('Engine page path collision: duplicate candidate record ID.');
  }
  const planned = entries.map((entry) => ({ ...entry, base: entry.stem }));
  const isTaken = (stem, counts) => counts.get(stem) > 1 || reservedPaths.has(`${stem}.html`);
  const bases = pathCounts(planned);
  for (const entry of planned) {
    if (!isTaken(entry.stem, bases)) continue;
    const cc = entry.record.displacement.match(/\b(\d{1,2}(?:,\d{3})+|\d+)\s*(?:cc|cm³|cm3)\b/i)?.[1];
    if (cc) entry.stem += `-${cc.replaceAll(',', '')}`;
  }
  const displacements = pathCounts(planned);
  for (const entry of planned) {
    if (!isTaken(entry.stem, displacements)) continue;
    const { from, to } = entry.record.verification.scope.years;
    entry.stem += `-${from}-${to}`;
  }
  const years = pathCounts(planned);
  for (const entry of planned) {
    if (isTaken(entry.stem, years)) entry.stem += `-${entry.record.id}`;
  }
  const used = new Set(reservedPaths);
  const plannedPaths = new Set(planned.map(({ stem }) => `${stem}.html`));
  return planned.map(({ record, base, stem }) => {
    if (!enginePathPattern.test(`${stem}.html`)) throw new Error(`Invalid engine page path for ${record.id}: ${stem}.html.`);
    let path = `${stem}.html`;
    if (used.has(path)) {
      let suffix = 2;
      do {
        path = `${stem}-${suffix++}.html`;
      } while (used.has(path) || plannedPaths.has(path));
    }
    used.add(path);
    return { record, path, disambiguated: path !== `${base}.html` };
  });
}

export function selectEnginePages(records, config, { pages, owners }) {
  const byId = new Map(records.map((record) => [record.id, record]));
  const pinned = [...pages.values()].map(({ recordId, path }) => {
    const record = byId.get(recordId);
    if (!record) throw new Error(`Published engine record ${recordId} is missing from source data (${path}).`);
    const issue = publicationIssue(record);
    if (issue) throw new Error(`Published engine record ${recordId} is no longer eligible (${path}): ${issue}.`);
    return { record, path, disambiguated: path !== `${stemFor(record).stem}.html` };
  });
  const manualIds = new Set(config.manualPages.map((entry) => entry.recordId));
  const regionRank = new Map(config.regionOrder.map((region, index) => [region, index]));
  const makerRank = new Map(config.makerPriority.map((maker, index) => [maker, index]));
  const candidates = [];
  const skipped = {};
  let eligible = 0;
  let reserved = 0;
  for (const record of records) {
    const issue = publicationIssue(record);
    if (issue) {
      skipped[issue] = (skipped[issue] ?? 0) + 1;
      continue;
    }
    eligible += 1;
    if (manualIds.has(record.id)) {
      reserved += 1;
      continue;
    }
    if (!pages.has(record.id)) candidates.push({ ...stemFor(record), record });
  }
  candidates.sort((a, b) => regionRank.get(a.record.regionKey) - regionRank.get(b.record.regionKey)
    || (makerRank.get(a.slug) ?? makerRank.size) - (makerRank.get(b.slug) ?? makerRank.size)
    || compareText(a.slug, b.slug) || compareText(a.identity, b.identity) || compareText(a.record.id, b.record.id));
  const available = Math.max(0, config.maxPages - pinned.length);
  const added = resolvePagePaths(candidates.slice(0, available), new Set(owners.keys()));
  const selected = [...pinned, ...added];
  const urlRegistry = { schemaVersion: 1, pages: [
    ...pages.values(), ...added.map(({ record, path }) => ({ recordId: record.id, path }))
  ].sort((a, b) => compareText(a.recordId, b.recordId)) };
  return { selected, eligible, skipped, reserved, capped: candidates.length - added.length, urlRegistry };
}

export function buildEngineRoutes(selected, records, manualRoutes) {
  const published = new Map(selected.map(({ record, path }) => [record.id, path]));
  const owners = new Map();
  for (const record of records) {
    for (const key of new Set(identityValues(record).map(pageKey).filter(Boolean))) {
      if (!owners.has(key)) owners.set(key, []);
      owners.get(key).push(record.id);
    }
  }
  const reserved = new Set(Object.keys(manualRoutes).map(pageKey));
  for (const record of records) {
    if (Object.hasOwn(manualRoutes, record.id)) {
      for (const value of identityValues(record)) reserved.add(pageKey(value));
    }
  }
  const routes = Object.create(null);
  const ambiguous = [];
  for (const key of [...owners.keys()].sort(compareText)) {
    const ids = owners.get(key);
    if (reserved.has(key) || !ids.some((id) => published.has(id))) continue;
    if (ids.length > 1) ambiguous.push(key);
    else routes[key] = published.get(ids[0]);
  }
  const routesByRecordId = Object.fromEntries([...published].sort(([left], [right]) => compareText(left, right)));
  return { routes, routesByRecordId, ambiguous };
}
