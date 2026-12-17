import fs from 'node:fs';

const oilGuideSeo = /(<link rel="canonical" href="https:\/\/d3orient\.com\/oil-guide\.html">)\n  <!-- seo:start -->[\s\S]*?\n  <!-- seo:end -->/;

export function readProtectedFile(file) {
  const contents = fs.readFileSync(new URL('../../' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  // The historical hashes protect the Oil Guide implementation outside its generated SEO metadata.
  return file === 'oil-guide.html' ? contents.replace(oilGuideSeo, '$1') : contents;
}
