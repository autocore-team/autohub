export const migrationsPath = 'data/pcd/slug-migrations.json';
const pcdPath = /^pcd\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\.html$/;

export function validateSlugMigrations(ledger, manifest) {
  if (ledger.schemaVersion !== 1 || !Array.isArray(ledger.migrations)) throw new Error('Invalid PCD slug migration ledger.');
  const published = manifest && new Map(manifest.map((entry) => [entry.path, entry]));
  let previous = '';
  for (const { from, to, recordId } of ledger.migrations) {
    const target = published?.get(to);
    if (typeof from !== 'string' || typeof to !== 'string' || !pcdPath.test(from) || !pcdPath.test(to)
      || from <= previous || from === to || typeof recordId !== 'string' || !recordId
      || (published && (published.has(from) || target?.origin !== 'generated' || target.recordId !== recordId))) {
      throw new Error(`Invalid permanent PCD migration: ${from} → ${to} (${recordId}).`);
    }
    previous = from;
  }
  return ledger.migrations;
}

export function planSlugMigrations(previous, current, history) {
  const published = new Map(current.filter(({ origin }) => origin === 'generated').map((entry) => [entry.recordId, entry.path]));
  const moves = new Map(history.map((entry) => [entry.from, { ...entry, to: published.get(entry.recordId) }]));
  for (const entry of previous) {
    if ((entry.origin ?? entry.mode) !== 'generated') continue;
    const to = published.get(entry.recordId);
    if (!to || to === entry.path) continue;
    if (moves.has(entry.path) && moves.get(entry.path).recordId !== entry.recordId) {
      throw new Error(`PCD migration path reused by another record: ${entry.path}.`);
    }
    moves.set(entry.path, { from: entry.path, to, recordId: entry.recordId });
  }
  const migrations = [...moves.values()].sort((a, b) => a.from < b.from ? -1 : Number(a.from > b.from));
  const ledger = { schemaVersion: 1, migrations };
  validateSlugMigrations(ledger, current);
  return ledger;
}
