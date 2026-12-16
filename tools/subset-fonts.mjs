/* ==========================================================================
   Subsets the local Thmanyah WOFF2 fonts to the characters the website uses
   plus the complete Arabic, Latin and punctuation ranges. Keeps the exact
   glyph outlines and Arabic shaping features; only unused glyphs are removed.

   Run after editing site copy: node tools/subset-fonts.mjs
   Requires devDependency `subset-font` (npm install).
   ========================================================================== */

import subsetFont from 'subset-font';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'assets', 'tests'].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(html|js|mjs|txt|xml|json)$/.test(entry.name)) out.push(p);
  }
  return out;
}

let chars = '';
for (let i = 0x20; i <= 0x7e; i++) chars += String.fromCharCode(i);
for (const [a, b] of [
  [0x0600, 0x06ff],
  [0x0750, 0x077f],
  [0x08a0, 0x08ff],
  [0x2000, 0x206f],
  [0xfb50, 0xfdff],
  [0xfe70, 0xfeff]
]) {
  for (let i = a; i <= b; i++) chars += String.fromCharCode(i);
}
for (const file of walk(ROOT)) chars += fs.readFileSync(file, 'utf8');
for (const extra of ['assets/js/main.js', 'assets/js/portfolio-data.js', 'tools/site-data.mjs']) {
  chars += fs.readFileSync(path.join(ROOT, extra), 'utf8');
}
const text = [...new Set(chars)].join('');

const fontDirs = [
  'assets/font/thmanya/desplay/woff2',
  'assets/font/thmanya/sans/woff2',
  'assets/font/thmanya/text/woff2'
];
let before = 0;
let after = 0;
for (const rel of fontDirs) {
  const dir = path.join(ROOT, rel);
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.woff2'))) {
    const p = path.join(dir, file);
    const input = fs.readFileSync(p);
    const output = await subsetFont(input, text, { targetFormat: 'woff2' });
    if (output.length < input.length) {
      fs.writeFileSync(p, output);
    }
    before += input.length;
    after += Math.min(input.length, output.length);
    console.log(file, input.length, '->', Math.min(input.length, output.length));
  }
}
console.log(`Total ${(before / 1024).toFixed(1)} KiB -> ${(after / 1024).toFixed(1)} KiB`);
