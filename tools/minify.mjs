import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'fs';

const src = process.argv[2], out = process.argv[3];
let html = readFileSync(src, 'utf8');

async function replaceAsync(str, re, fn) {
  const parts = []; let last = 0, m;
  re.lastIndex = 0;
  while ((m = re.exec(str)) !== null) {
    parts.push(str.slice(last, m.index), await fn(m));
    last = m.index + m[0].length;
  }
  parts.push(str.slice(last));
  return parts.join('');
}

// CSS
html = await replaceAsync(html, /<style>([\s\S]*?)<\/style>/g, async (m) => {
  const r = await esbuild.transform(m[1], { loader: 'css', minify: true });
  return '<style>' + r.code.trim() + '</style>';
});

// JS — keep the tag's own attributes (type="module" matters)
html = await replaceAsync(html, /<script([^>]*)>([\s\S]*?)<\/script>/g, async (m) => {
  if (!m[2].trim()) return m[0];
  const r = await esbuild.transform(m[2], {
    loader: 'js', minify: true,
    format: /type=["']module["']/.test(m[1]) ? 'esm' : undefined,
  });
  return '<script' + m[1] + '>' + r.code.trim() + '</script>';
});

// HTML comments (not inside script/style — those are already gone)
html = html.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
// Collapse inter-tag whitespace only; never touch text runs.
html = html.replace(/>\s{2,}</g, '><').replace(/\n{2,}/g, '\n');

writeFileSync(out, html);
console.log(`${src} ${readFileSync(src).length} -> ${out} ${readFileSync(out).length}`);
