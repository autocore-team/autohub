import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { publicOrigin, isRedirectPage, isUtilityPage } from '../site-sitemaps.mjs';
import { isOwnedPcdStub, migrationsPath, stubMarker, validateSlugMigrations } from './slug-migrations.mjs';
import { generatedMarker } from './pcd-page-template.mjs';
import { readPcdUrlRegistry, validatePcdUrlRegistry } from './url-registry.mjs';

const { escapeHtml } = createRequire(import.meta.url)('../../assets/js/pcd-security.js');
const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function renderStub({ from, to }) {
  const target = escapeHtml(path.posix.relative(path.posix.dirname(from), to));
  const canonical = escapeHtml(`${publicOrigin}/${to}`);
  return `<!doctype html>
${stubMarker}
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Moved — D3 Orient</title>
  <link rel="canonical" href="${canonical}">
  <meta http-equiv="refresh" content="0; url=${target}">
  <link rel="icon" type="image/svg+xml" href="../../favicon.svg">
</head>
<body data-redirect-to="${escapeHtml(to)}">
  <p><a href="${target}">This page moved to the updated wheel fitment page</a>.</p>
</body>
</html>
`;
}

const manifest = JSON.parse(read('data/pcd/pages-manifest.json')).pages;
const migrations = validateSlugMigrations(JSON.parse(read(migrationsPath)), manifest);
const generated = manifest.filter(({ origin }) => origin === 'generated');
const manualPaths = manifest.filter(({ origin }) => origin === 'manual').map(({ path }) => path);
const { pages: registered } = validatePcdUrlRegistry(readPcdUrlRegistry(), manualPaths, migrations);
if (registered.size !== generated.length || generated.some(({ path, recordId }) => registered.get(recordId)?.path !== path)) {
  throw new Error('PCD URL registry and page manifest differ. Run npm run pcd:pages:generate first.');
}
const owners = new Map([
  ...generated.map(({ path, recordId }) => [path, recordId]),
  ...migrations.map(({ from, recordId }) => [from, recordId])
]);
const stale = migrations.flatMap((move) => {
  if (!fs.lstatSync(path.join(root, move.to), { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Missing or invalid PCD redirect destination ${move.to}.`);
  }
  const targetHtml = read(move.to);
  if (isRedirectPage(targetHtml) || isUtilityPage(targetHtml)
    || !targetHtml.startsWith(`<!doctype html>\n${generatedMarker}\n`)
    || !targetHtml.includes(`<main data-pcd-record="${move.recordId}">`)
    || !targetHtml.includes(`<link rel="canonical" href="${publicOrigin}/${move.to}">`)) {
    throw new Error(`Invalid content at PCD redirect destination ${move.to}.`);
  }
  const file = path.join(root, move.from);
  const stub = renderStub(move);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat) {
    if (!stat.isFile()) throw new Error(`PCD redirect URL is occupied by a non-regular file: ${move.from}.`);
    const current = read(move.from);
    const html = current.replaceAll('\r\n', '\n');
    const ownedPage = html.startsWith(`<!doctype html>\n${generatedMarker}\n`)
      && html.includes(`<main data-pcd-record="${move.recordId}">`);
    if (!isOwnedPcdStub(html, move.recordId, owners) && !ownedPage) {
      throw new Error(`Refusing to overwrite unrelated content at ${move.from}.`);
    }
    if (current === stub) return [];
  }
  return [[file, stub, move.from]];
});
if (process.argv.includes('--check') && stale.length) {
  throw new Error(`PCD redirect stubs are stale. Run npm run pcd:stubs:generate.\n${stale.map(([, , from]) => from).join('\n')}`);
}
for (const [file, html] of stale) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}
console.log(`PCD redirect stubs are up to date (${migrations.length} permanent redirects via meta refresh).`);
