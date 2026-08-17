/**
 * Wraps the source fragment in a document shell and minifies it to index.html.
 *
 * src/cabinet.html is a fragment on purpose — <title>, <style>, markup and
 * <script>, with no <html>/<head>/<body>. That keeps it embeddable (it was
 * originally published as an artifact, which supplies its own shell) and means
 * the shell lives in exactly one place: here.
 */
import { readFileSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';

const SRC = 'src/cabinet.html';
const OUT = 'index.html';

const raw = readFileSync(SRC, 'utf8');
const m = /^\s*<title>(.*?)<\/title>\s*/s.exec(raw);
const title = m ? m[1].trim() : 'High Limit Cabinet';
const body = m ? raw.slice(m[0].length) : raw;

const doc = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">`
  + `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">`
  + `<meta name="theme-color" content="#171214">`
  + `<meta name="mobile-web-app-capable" content="yes">`
  + `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`
  + `<meta name="apple-mobile-web-app-title" content="High Limit">`
  + `<title>${title}</title></head><body>${body}</body></html>`;

writeFileSync('.build.tmp.html', doc);
execFileSync('node', ['tools/minify.mjs', '.build.tmp.html', OUT], { stdio: 'inherit' });
execFileSync('rm', ['-f', '.build.tmp.html']);
console.log(`built ${OUT} from ${SRC}`);
