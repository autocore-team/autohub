export const batchLimit = 120;

export const manualPages = [
  { path: 'pcd/bmw/e46.html', recordIds: [
    'bmw-3-series-e46-1998-2006-5x120',
    'bmw-3-series-e46-m3-2000-2006-5x120',
    'bmw-3-series-e46-m3-csl-2003-5x120'
  ] },
  { path: 'pcd/bolt-pattern/5x108.html', recordIds: [] },
  { path: 'pcd/bolt-pattern/5x110.html', recordIds: [] },
  { path: 'pcd/opel/astra.html', recordIds: [
    'opel-vauxhall-astra-h-2004-2010-5x110',
    'opel-vauxhall-astra-h-2004-2010-4x100'
  ] },
  { path: 'pcd/volvo/s70.html', recordIds: ['volvo-s70-p80-1997-2000-5x108'] },
  { path: 'pcd/vw/golf-5.html', recordIds: ['volkswagen-golf-mk5-2003-2008-5x112'] }
];

const manualIds = new Set(manualPages.flatMap(({ recordIds }) => recordIds));
const manualPaths = new Set(manualPages.map(({ path }) => path));
const alphabetical = new Intl.Collator('en');
const safeSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isPublishable(record) {
  return ['verified', 'corroborated'].includes(record.verificationStatus)
    && Array.isArray(record.sources) && record.sources.length > 0
    && Number.isInteger(record.boltPattern?.holes) && record.boltPattern.holes > 0
    && Number.isFinite(record.boltPattern?.diameterMm) && record.boltPattern.diameterMm > 0
    && Number.isFinite(record.centerBore) && record.centerBore > 0
    && typeof record.threadSize === 'string' && record.threadSize.trim().length > 0
    && Number.isFinite(record.offset?.minEt) && Number.isFinite(record.offset?.maxEt)
    && record.offset.minEt <= record.offset.maxEt
    && Array.isArray(record.tireSizes) && record.tireSizes.length > 0;
}

export function selectPublishableRecords(records, { limit = batchLimit } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('PCD page limit must be a non-negative integer.');
  return records.filter((record) => isPublishable(record) && !manualIds.has(record.id))
    .sort((left, right) => alphabetical.compare(left.maker, right.maker)
      || alphabetical.compare(left.model, right.model)
      || alphabetical.compare(left.generation, right.generation)
      || alphabetical.compare(left.id, right.id))
    .slice(0, limit);
}

function basePath(record) {
  const generationSlug = record.generation.normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (![record.makerSlug, record.modelSlug, generationSlug].every((slug) => typeof slug === 'string' && safeSlug.test(slug))) {
    throw new Error(`Invalid PCD page slug for ${record.id}.`);
  }
  return `pcd/${record.makerSlug}/${record.modelSlug}-${generationSlug}`;
}

export function buildPagePaths(records) {
  const entries = records.map((record) => ({ record, base: basePath(record) }));
  const counts = new Map();
  for (const { base } of entries) counts.set(base, (counts.get(base) ?? 0) + 1);
  const usedPaths = new Set(manualPaths);
  return entries.map(({ record, base }) => {
    let path = `${base}.html`;
    if (counts.get(base) > 1) {
      const from = Math.min(...record.years.map((interval) => interval.from));
      const to = Math.max(...record.years.map((interval) => interval.to));
      if (!Number.isInteger(from) || !Number.isInteger(to)) throw new Error(`Missing year bounds for ${record.id}.`);
      path = `${base}-${from}-${to}.html`;
    }
    if (usedPaths.has(path)) throw new Error(`PCD page path collision: ${path} (${record.id}).`);
    usedPaths.add(path);
    return { path, record };
  });
}
