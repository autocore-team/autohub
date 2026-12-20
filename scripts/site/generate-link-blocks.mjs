import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSourceData } from '../engines/lib.mjs';
import { readPageDictionary } from '../i18n/render-language-page.mjs';
import {
  engineIndex, engineRelatedBlock, homepageBrowsePages, patternCategory, pcdCategoryBlock, pcdIndex,
  pcdRelatedBlock, renderBrowseBlock, renderIndexBlock
} from './link-graph.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));

function updateBlock(html, source, kind, block, insertionPoint) {
  const newline = html.includes('\r\n') ? '\r\n' : '\n';
  const rendered = block.replaceAll('\n', newline);
  const start = `<!-- links:${kind}:start -->`;
  const end = `<!-- links:${kind}:end -->`;
  const starts = html.split(start).length - 1;
  const ends = html.split(end).length - 1;
  if (starts !== ends || starts > 1 || (starts && html.indexOf(start) > html.indexOf(end))) {
    throw new Error(`${source} has invalid ${kind} link markers.`);
  }
  if (starts) {
    const from = html.lastIndexOf('\n', html.indexOf(start)) + 1;
    const to = html.indexOf(end) + end.length;
    return html.slice(0, from) + rendered + html.slice(to);
  }
  const matches = [...html.matchAll(insertionPoint)];
  if (matches.length !== 1) throw new Error(`${source} needs exactly one insertion point for the ${kind} link block.`);
  const { index } = matches[0];
  const prefix = html.slice(0, index);
  return prefix + (prefix.endsWith('\n') ? '' : newline) + rendered + newline + html.slice(index);
}

function build() {
  const pcd = readJson('data/pcd/pages-manifest.json').pages;
  const engines = readJson('data/engines/pages-manifest.json').pages;
  const pcdRecords = new Map(readJson('data/pcd/source/vehicles.json').records.map((record) => [record.id, record]));
  const engineRecords = new Map(readSourceData().records.map((record) => [record.id, record]));
  for (const { path: file } of [...pcd, ...engines]) {
    if (!fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`Missing manifest page ${file}. Run the PCD and engine page generators first.`);
    }
  }
  const outputs = new Map();
  const home = 'index.html';
  const homeHtml = read(home);
  const browsePages = homepageBrowsePages(pcd, engines, {
    pcdRecords, engineRecords,
    pcdMakerPriority: readJson('data/pcd/pages.config.json').makerPriority,
    engineMakerPriority: readJson('data/engines/pages.config.json').makerPriority
  });
  const browseBlock = renderBrowseBlock(browsePages, readPageDictionary(homeHtml).en);
  outputs.set(home, updateBlock(homeHtml, home, 'browse', browseBlock, /^    <section class="section trust-section"/gm));

  // This generator also owns the hub indexes and the related blocks on manual pages.
  for (const [source, groups, title] of [
    ['pcd.html', pcdIndex(pcd, pcdRecords), 'Browse all fitment pages'],
    ['engines.html', engineIndex(engines, engineRecords), 'Browse all engine pages']
  ]) {
    const block = renderIndexBlock(groups, { source, title });
    outputs.set(source, updateBlock(read(source), source, 'index', block, /^    <div class="disclaimer"/gm));
  }
  const categoryPaths = new Set(pcd.filter(({ path }) => patternCategory(path)).map(({ path }) => path));
  for (const { path: source, recordId } of pcd.filter((page) => page.origin === 'manual')) {
    const category = patternCategory(source);
    const record = pcdRecords.get(recordId);
    const pattern = record?.boltPattern;
    const hasBoltPage = pattern && categoryPaths.has(`pcd/bolt-pattern/${pattern.holes}x${pattern.diameterMm}.html`);
    const block = category ? pcdCategoryBlock(category, pcd, pcdRecords, source)
      : pcdRelatedBlock(record, pcd, pcdRecords, { source, hasBoltPage });
    outputs.set(source, updateBlock(read(source), source, 'related', block, /<div class="notice">/g));
  }
  for (const { path: source, recordId, localized } of engines.filter((page) => page.origin === 'manual')) {
    const block = engineRelatedBlock(engineRecords.get(recordId), engines, engineRecords, { source, localized });
    outputs.set(source, updateBlock(read(source), source, 'related', block, /^  <\/main>/gm));
  }
  return outputs;
}

const stale = [...build()].filter(([file, html]) => read(file) !== html);
if (process.argv.includes('--check') && stale.length) {
  throw new Error(`Managed link blocks are stale. Run npm run site:links:generate.\n${stale.map(([file]) => file).join('\n')}`);
}
for (const [file, html] of stale) fs.writeFileSync(path.join(root, file), html);
console.log(stale.length ? `Updated link blocks in ${stale.length} source pages.` : 'Managed link blocks are up to date.');
