import fs from 'node:fs';
import { containsMaker, generationLabel, generationPart, modelPart } from './page-names.mjs';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const pagePattern = /^pcd\/([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9]+(?:-[a-z0-9]+)*)\.html$/;

function isNormalizedPath(file) {
  const match = pagePattern.exec(file);
  return Boolean(match && !/\d{8}/.test(file) && !containsMaker(match[2], match[1]));
}

export function loadPageConfig() {
  const config = JSON.parse(fs.readFileSync(new URL('../../data/pcd/pages.config.json', import.meta.url), 'utf8'));
  if (config.schemaVersion !== 1 || !Number.isSafeInteger(config.batch) || config.batch < 1
    || !Number.isSafeInteger(config.maxPages) || config.maxPages < 1
    || !Array.isArray(config.makerPriority) || !config.makerPriority.every((slug) => typeof slug === 'string' && slugPattern.test(slug))
    || new Set(config.makerPriority).size !== config.makerPriority.length
    || !Array.isArray(config.manualPages) || !config.manualPages.every((file) => typeof file === 'string' && isNormalizedPath(file))
    || new Set(config.manualPages).size !== config.manualPages.length
    || (config.catalogOnlyPages !== undefined && (!Array.isArray(config.catalogOnlyPages)
      || !config.catalogOnlyPages.every((file) => config.manualPages.includes(file))
      || new Set(config.catalogOnlyPages).size !== config.catalogOnlyPages.length))) {
    throw new Error('Invalid PCD page configuration.');
  }
  return config;
}

export function isPublishable(record) {
  return ['verified', 'corroborated'].includes(record.verificationStatus)
    && Array.isArray(record.sources) && record.sources.length > 0
    && Number.isInteger(record.boltPattern?.holes) && record.boltPattern.holes >= 3 && record.boltPattern.holes <= 10
    && Number.isFinite(record.boltPattern?.diameterMm) && record.boltPattern.diameterMm > 0
    && Number.isFinite(record.centerBore) && record.centerBore > 0
    && typeof record.threadSize === 'string' && record.threadSize.trim().length > 0
    && ['bolt', 'nut'].includes(record.fastenerType)
    && Number.isFinite(record.offset?.minEt) && Number.isFinite(record.offset?.maxEt)
    && record.offset.minEt <= record.offset.maxEt
    && Array.isArray(record.tireSizes) && record.tireSizes.length > 0
    && Array.isArray(record.years) && record.years.length > 0
    && record.years.every(({ from, to }) => Number.isInteger(from) && Number.isInteger(to) && from <= to)
    && Array.isArray(record.market) && record.market.length > 0
    && record.market.every((code) => typeof code === 'string' && code.trim().length > 0);
}

function basePath(record) {
  const generation = generationLabel(record);
  const generationSlug = generationPart(generation);
  const model = modelPart(record.makerSlug, record.modelSlug);
  if (![record.makerSlug, model].every((slug) => slugPattern.test(slug)) || (generation && !slugPattern.test(generationSlug))) {
    throw new Error(`Invalid PCD page slug for ${record.id}.`);
  }
  return `pcd/${record.makerSlug}/${[model, generationSlug].filter(Boolean).join('-')}`;
}

function compareText(left, right) {
  return left < right ? -1 : Number(left > right);
}

export function selectPublishableRecords(records, config, { limit = config.maxPages } = {}) {
  const priority = new Map(config.makerPriority.map((maker, index) => [maker, index]));
  const manualPaths = new Set(config.manualPages);
  const rank = (record) => priority.get(record.makerSlug) ?? priority.size;
  return records.filter((record) => isPublishable(record) && !manualPaths.has(`${basePath(record)}.html`))
    .sort((left, right) => rank(left) - rank(right)
      || compareText(left.makerSlug, right.makerSlug)
      || compareText(left.modelSlug, right.modelSlug)
      || compareText(left.generation, right.generation)
      || compareText(left.id, right.id))
    .slice(0, limit);
}

function pathCounts(entries) {
  const counts = new Map();
  for (const { stem } of entries) counts.set(stem, (counts.get(stem) ?? 0) + 1);
  return counts;
}

export function buildPagePaths(records, config) {
  const entries = records.map((record) => {
    const base = basePath(record);
    return { record, base, stem: base };
  });
  const baseCounts = pathCounts(entries);
  for (const entry of entries) {
    if (baseCounts.get(entry.stem) === 1) continue;
    const from = Math.min(...entry.record.years.map((interval) => interval.from));
    const to = Math.max(...entry.record.years.map((interval) => interval.to));
    entry.stem += `-${from}-${to}`;
  }
  const yearCounts = pathCounts(entries);
  const usedPaths = new Set(config.manualPages);
  return entries.map(({ record, base, stem }) => {
    if (yearCounts.get(stem) > 1) {
      const { holes, diameterMm } = record.boltPattern;
      stem += `-${holes}x${String(diameterMm).replace('.', '-')}`;
    }
    const path = `${stem}.html`;
    if (!isNormalizedPath(path) || usedPaths.has(path) || config.manualPages.includes(`${base}.html`)) {
      throw new Error(`PCD page path collision or invalid path: ${path} (${record.id}).`);
    }
    usedPaths.add(path);
    return { path, record, collisionResolved: stem !== base };
  });
}
