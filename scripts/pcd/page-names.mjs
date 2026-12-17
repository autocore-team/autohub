const spanPattern = /\b((?:18|19|20|21)\d{2})\s*(?:[-‐‑‒–—−]|\.\.)\s*((?:18|19|20|21)\d{2}|present)\b/gi;
const yearPattern = /\b(?:18|19|20|21)\d{2}\b/;

export function slugifyPart(value) {
  return value.toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-').replace(/^-|-$/g, '');
}

export function modelPart(makerSlug, modelSlug) {
  const maker = slugifyPart(makerSlug);
  const model = slugifyPart(modelSlug);
  return maker && model.startsWith(`${maker}-`) ? model.slice(maker.length + 1) || model : model;
}

export function generationLabel({ maker, model, generation }) {
  const label = generation.trim();
  const prefix = `${maker} ${model}`;
  const lower = label.toLowerCase();
  const match = prefix.toLowerCase();
  if (lower === match) return '';
  if (lower.startsWith(match) && /^\s/.test(label.slice(prefix.length))) return label.slice(prefix.length).trim();
  return label;
}

export function generationPart(generation) {
  return slugifyPart(generation.replace(spanPattern, '$1-$2'));
}

export function containsMaker(part, maker) {
  return `-${part}-`.includes(`-${maker}-`);
}

export function formatPcdIdentity(record) {
  const model = `${record.maker} ${record.model}`;
  const generation = generationLabel(record);
  const years = record.years.map(({ from, to }) => from === to ? String(from) : `${from}–${to}`).join(' / ');
  if (!generation) return { identity: `${model} (${years})`, generation, years };
  if (!yearPattern.test(generation)) return { identity: `${model} ${generation} (${years})`, generation, years };

  const spans = [...generation.matchAll(spanPattern)];
  const remaining = generation.replace(spanPattern, '');
  if (spans.length !== 1 || yearPattern.test(remaining) || (spans[0][2] !== 'present' && Number(spans[0][1]) >= Number(spans[0][2]))) {
    throw new Error(`Unsupported PCD generation year label for ${record.id}: ${generation}.`);
  }
  const [, from, to] = spans[0];
  const sameSpan = years === `${from}–${to}`;
  const identity = sameSpan ? `${model} ${years}` : `${model} ${years} (${generation} generation)`;
  return { identity, generation, years };
}
