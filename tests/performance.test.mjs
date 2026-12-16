import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const read = (rel) => fs.readFileSync(path.join(DIST, rel));
const gzipSize = (rel) => zlib.gzipSync(read(rel), { level: 9 }).length;

test('performance budgets: compressed critical assets in dist stay within budget', () => {
  const budgets = [
    ['index.html', 8500],
    ['assets/css/style.css', 13000],
    ['assets/js/main.js', 18000],
    ['assets/js/portfolio-data.js', 4000],
    ['assets/js/portfolio-opt.js', 5000],
    ['assets/js/analytics.js', 2500],
    ['assets/js/analytics-config.js', 300]
  ];
  for (const [file, budget] of budgets) {
    const size = gzipSize(file);
    assert.ok(size <= budget, `${file} gzip ${size}B exceeds budget ${budget}B`);
  }
  const totalJs = ['assets/js/main.js', 'assets/js/portfolio-data.js', 'assets/js/portfolio-opt.js', 'assets/js/vendor/lenis.min.js', 'assets/js/analytics.js', 'assets/js/analytics-config.js']
    .reduce((sum, f) => sum + gzipSize(f), 0);
  assert.ok(totalJs <= 40000, `total JS gzip ${totalJs}B exceeds 40000B`);
});

test('performance budgets: initial font payload in dist remains optimized', () => {
  // Font faces loaded for the home page in Chromium (see tools/subset-fonts.mjs).
  const fonts = [
    'assets/font/thmanya/desplay/woff2/thmanyahserifdisplay-Black.woff2',
    'assets/font/thmanya/desplay/woff2/thmanyahserifdisplay-Bold.woff2',
    'assets/font/thmanya/text/woff2/thmanyahseriftext-Regular.woff2',
    'assets/font/thmanya/sans/woff2/thmanyahsans-Regular.woff2',
    'assets/font/thmanya/sans/woff2/thmanyahsans-Medium.woff2',
    'assets/font/thmanya/sans/woff2/thmanyahsans-Bold.woff2'
  ];
  let total = 0;
  for (const f of fonts) {
    const size = fs.statSync(path.join(DIST, f)).size;
    total += size;
    assert.ok(size <= 70000, `${f} is ${size}B (expected subset <= 70KB)`);
  }
  assert.ok(total <= 360000, `initial fonts total ${total}B exceeds 360000B`);
});

test('hero responsive image variants exist in dist, shrink on small screens and are wired into preload/picture', async () => {
  const file = path.join(DIST, 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  const specs = [
    ['assets/site/hero-480.webp', 480, 26000],
    ['assets/site/hero-720.webp', 720, 38000],
    ['assets/site/hero-900.webp', 900, 50000]
  ];
  let prev = 0;
  for (const [rel, width, maxBytes] of specs) {
    const p = path.join(DIST, rel);
    assert.ok(fs.existsSync(p), `${rel} exists in dist`);
    const info = await sharp(p).metadata();
    assert.equal(info.width, width, `${rel} width`);
    assert.ok(info.height > 0 && info.format === 'webp');
    const size = fs.statSync(p).size;
    assert.ok(size <= maxBytes, `${rel} ${size}B exceeds ${maxBytes}B`);
    assert.ok(size > prev, 'larger variants should not be unexpectedly smaller');
    prev = size;
  }
  const preload = /<link rel="preload" as="image" type="image\/webp"[^>]*>/.exec(html)?.[0] || '';
  assert.match(preload, /hero-480\.webp 480w/);
  assert.match(preload, /hero-720\.webp 720w/);
  assert.match(preload, /hero-900\.webp 900w/);
  assert.match(preload, /imagesizes="\(max-width: 780px\) 90vw, 60vw"/);
  const source = /<source type="image\/webp" srcset="assets\/site\/hero-480\.webp 480w[^"]*"/.exec(html)?.[0] || '';
  assert.ok(source.includes('hero-720.webp 720w'));
  assert.ok(source.includes('hero-900.webp 900w'));
  const heroImg = /<img src="assets\/images\/Home Page\.png"[^>]*>/.exec(html)?.[0] || '';
  assert.match(heroImg, /fetchpriority="high"/);
  assert.match(heroImg, /decoding="sync"/);
  assert.doesNotMatch(heroImg, /decoding="async"/);
  // Mutable site assets must not live under the immutable hashed directory.
  assert.ok(!fs.existsSync(path.join(DIST, 'assets/opt/site')));
});
