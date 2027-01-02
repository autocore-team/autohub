import path from 'node:path';
import { ROOT_DIR, readText } from './lib.mjs';
import { enginePathPattern } from './engine-page-selection.mjs';
import { publicOrigin } from '../site-sitemaps.mjs';

export const registryPath = 'data/engines/url-registry.json';
export const volvoPage = { recordId: 'volvo-b5202s', path: 'engines/volvo-b5202.html' };
export const redirectMarker = '<!-- Generated engine URL redirect. Do not edit manually. -->';
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function readEngineUrlRegistry() {
  return JSON.parse(readText(path.join(ROOT_DIR, registryPath)));
}

export function validateEngineUrlRegistry(registry, manualPages) {
  if (registry?.schemaVersion !== 1 || !Array.isArray(registry.pages)) {
    throw new Error(`Invalid engine URL registry: ${registryPath}.`);
  }
  const manualIds = new Set([volvoPage, ...manualPages].map(({ recordId }) => recordId));
  const owners = new Map([volvoPage, ...manualPages].map(({ path, recordId }) => [path, recordId]));
  const pages = new Map();
  const redirects = new Map();
  for (const entry of registry.pages) {
    const { recordId, path, previousPaths = [] } = entry ?? {};
    if (typeof recordId !== 'string' || !idPattern.test(recordId) || !Array.isArray(previousPaths)) {
      throw new Error(`Invalid engine URL registry entry for ${recordId}.`);
    }
    if (pages.has(recordId) || manualIds.has(recordId)) {
      throw new Error(`Engine URL registry has a duplicate or manual record ID: ${recordId}.`);
    }
    pages.set(recordId, entry);
    for (const url of [path, ...previousPaths]) {
      if (typeof url !== 'string' || !enginePathPattern.test(url)) {
        throw new Error(`Invalid engine URL in registry for ${recordId}: ${url}.`);
      }
      if (owners.has(url)) {
        throw new Error(`Engine URL registry conflict at ${url} (${owners.get(url)} and ${recordId}).`);
      }
      owners.set(url, recordId);
    }
    // Historical URLs always point straight to this record's current canonical URL.
    for (const from of previousPaths) redirects.set(from, { from, to: path, recordId });
  }
  return { pages, owners, redirects };
}

export function renderEngineRedirect({ to, recordId }) {
  const target = path.posix.basename(to);
  return `<!doctype html>
${redirectMarker}
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Moved — D3 Orient</title>
  <link rel="canonical" href="${publicOrigin}/${to}">
  <meta http-equiv="refresh" content="0; url=${target}">
</head>
<body data-redirect-to="${to}" data-engine-record="${recordId}">
  <p><a href="${target}">Continue to the engine reference page</a>.</p>
</body>
</html>
`;
}
