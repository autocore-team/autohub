import fs from 'node:fs';
import { isNormalizedPath } from './page-selection.mjs';

export const registryPath = 'data/pcd/url-registry.json';
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function readPcdUrlRegistry() {
  return JSON.parse(fs.readFileSync(new URL(`../../${registryPath}`, import.meta.url), 'utf8'));
}

export function validatePcdUrlRegistry(registry, manualPaths, history) {
  if (registry?.schemaVersion !== 1 || !Array.isArray(registry.pages)) {
    throw new Error(`Invalid PCD URL registry: ${registryPath}.`);
  }
  const reservedPaths = new Set(manualPaths);
  for (const { from } of history) {
    if (reservedPaths.has(from)) throw new Error(`PCD historical URL conflicts with a manual page: ${from}.`);
    reservedPaths.add(from);
  }
  const pages = new Map();
  for (const entry of registry.pages) {
    const { recordId, path } = entry ?? {};
    if (typeof recordId !== 'string' || !idPattern.test(recordId) || typeof path !== 'string' || !isNormalizedPath(path)) {
      throw new Error(`Invalid PCD URL registry entry: ${path} (${recordId}).`);
    }
    if (pages.has(recordId) || reservedPaths.has(path)) {
      throw new Error(`PCD URL registry conflict: ${path} (${recordId}).`);
    }
    pages.set(recordId, entry);
    reservedPaths.add(path);
  }
  return { pages, reservedPaths };
}
