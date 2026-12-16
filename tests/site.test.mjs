import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { startServer, parseMeta, parseJsonLd, collectUrls } from './helpers.mjs';
import { runSmoke } from '../tools/smoke.mjs';
import {
  SITE_URL,
  BRAND,
  WORK_META,
  WORK_ORDER,
  SERVICES,
  PRIVACY_META
} from '../tools/site-data.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
let server;
let base;

const ROUTES = [
  { url: '/', title: BRAND.title, description: BRAND.description, og: '/assets/og/home.jpg' },
  ...SERVICES.map((s) => ({ url: `/services/${s.slug}/`, title: s.title, description: s.description, og: `/assets/og/service-${s.slug}.jpg` })),
  ...WORK_ORDER.map((id) => ({ url: `/work/${id}/`, title: WORK_META[id].title, description: WORK_META[id].description, og: `/assets/og/work-${id}.jpg` })),
  { url: '/privacy/', title: PRIVACY_META.title, description: PRIVACY_META.description, og: '/assets/og/privacy.jpg' }
];

let pageCache = new Map();

async function getPage(url) {
  if (!pageCache.has(url)) {
    const res = await fetch(base + url);
    const text = await res.text();
    pageCache.set(url, { res, text });
  }
  return pageCache.get(url);
}

before(async () => {
  assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'dist/ must exist; run node tools/build.mjs first');
  server = await startServer(DIST);
  base = server.base;
});
after(async () => { await server.close(); });

test('production routes return 200 HTML with unique complete SEO metadata', async () => {
  const titles = new Map();
  const descriptions = new Map();
  const canonicals = new Map();
  const ogImages = new Map();

  for (const route of ROUTES) {
    const { res, text } = await getPage(route.url);
    assert.equal(res.status, 200, `${route.url} status`);
    assert.match(res.headers.get('content-type') || '', /^text\/html; charset=utf-8/i);

    const meta = parseMeta(text);
    assert.match(meta.htmlAttrs, /lang="ar"/, `${route.url} lang`);
    assert.match(meta.htmlAttrs, /dir="rtl"/, `${route.url} dir`);
    assert.equal(meta.title, route.title, `${route.url} title`);
    assert.equal(meta.name('description'), route.description, `${route.url} description`);
    assert.ok(meta.name('description') && meta.name('description').length > 50, `${route.url} description length`);
    assert.match(meta.name('robots') || '', /index,\s*follow/, `${route.url} indexable robots`);
    assert.doesNotMatch(meta.name('robots') || '', /noindex/, `${route.url} no noindex`);

    const canonical = `${SITE_URL}${route.url}`;
    assert.equal(meta.canonical, canonical, `${route.url} canonical`);
    assert.match(meta.canonical, /^https:\/\//);

    // Open Graph
    assert.equal(meta.prop('og:title'), route.title);
    assert.equal(meta.prop('og:description'), route.description);
    assert.equal(meta.prop('og:url'), canonical);
    assert.equal(meta.prop('og:image'), `${SITE_URL}${route.og}`);
    assert.equal(meta.prop('og:image:width'), '1200');
    assert.equal(meta.prop('og:image:height'), '630');
    assert.equal(meta.prop('og:image:type'), 'image/jpeg');
    assert.ok(meta.prop('og:image:alt') && meta.prop('og:image:alt').length > 3);
    assert.ok(meta.prop('og:type'));
    assert.equal(meta.prop('og:site_name'), BRAND.name);
    assert.equal(meta.prop('og:locale'), 'ar_SA');

    // Twitter
    assert.equal(meta.name('twitter:card'), 'summary_large_image');
    assert.equal(meta.name('twitter:title'), route.title);
    assert.equal(meta.name('twitter:description'), route.description);
    assert.equal(meta.name('twitter:image'), `${SITE_URL}${route.og}`);
    assert.ok(meta.name('twitter:image:alt'));

    // Single tags, no duplicates
    for (const [key, val] of [['property', 'og:title'], ['property', 'og:image'], ['name', 'description'], ['name', 'twitter:image']]) {
      assert.equal(meta.metaCount(key, val), 1, `${route.url} ${val} count`);
    }

    // Headings, semantic structure, images
    const h1s = text.match(/<h1\b/gi) || [];
    assert.equal(h1s.length, 1, `${route.url} has exactly one h1`);
    assert.match(text, /<main\b/, `${route.url} main landmark`);
    assert.match(text, /<header\b/, `${route.url} header`);
    assert.match(text, /<footer\b/, `${route.url} footer`);
    assert.match(text, /class="skip-link"/, `${route.url} skip link`);
    const imgs = text.match(/<img\b[^>]*>/gi) || [];
    assert.ok(imgs.length > 0, `${route.url} has images`);
    for (const img of imgs) {
      const alt = /\balt="([^"]*)"/i.exec(img);
      assert.ok(alt && alt[1].trim().length > 0, `${route.url} img missing alt: ${img.slice(0, 100)}`);
    }
    assert.doesNotMatch(text, /Vite \+ React/i, `${route.url} no placeholder metadata`);

    // Uniqueness
    for (const [map, value, label] of [
      [titles, meta.title, 'title'],
      [descriptions, meta.name('description'), 'description'],
      [canonicals, meta.canonical, 'canonical'],
      [ogImages, meta.prop('og:image'), 'og:image']
    ]) {
      assert.ok(!map.has(value), `Duplicate ${label} on ${route.url} (also ${map.get(value)})`);
      map.set(value, route.url);
    }
  }
});

test('legal portfolio has the requested unique metadata and preview image', async () => {
  const { text } = await getPage('/work/law/');
  const meta = parseMeta(text);
  assert.equal(meta.title, 'رقيم | تصميم وتسويق للمحامين والمكاتب القانونية');
  assert.equal(meta.name('description'), 'نصنع حضورًا بصريًا احترافيًا للمحامين والمكاتب القانونية من خلال التصميم والهويات البصرية والتسويق الرقمي.');
  assert.equal(meta.prop('og:title'), 'رقيم | تصميم وتسويق للمحامين والمكاتب القانونية');
  assert.equal(meta.prop('og:description'), 'نصنع حضورًا بصريًا احترافيًا للمحامين والمكاتب القانونية من خلال التصميم والهويات البصرية والتسويق الرقمي.');
  assert.equal(meta.canonical, `${SITE_URL}/work/law/`);
  assert.equal(meta.prop('og:url'), `${SITE_URL}/work/law/`);
  assert.equal(meta.prop('og:image'), `${SITE_URL}/assets/og/work-law.jpg`);
  assert.equal(meta.prop('og:image:width'), '1200');
  assert.equal(meta.prop('og:image:height'), '630');
  assert.equal(meta.prop('og:image:type'), 'image/jpeg');
  assert.match(meta.prop('og:image:alt') || '', /المحامين|القانونية/);
  assert.equal(meta.name('twitter:card'), 'summary_large_image');
  assert.equal(meta.name('twitter:title'), 'رقيم | تصميم وتسويق للمحامين والمكاتب القانونية');
  assert.equal(meta.name('twitter:description'), 'نصنع حضورًا بصريًا احترافيًا للمحامين والمكاتب القانونية من خلال التصميم والهويات البصرية والتسويق الرقمي.');
  assert.equal(meta.name('twitter:image'), `${SITE_URL}/assets/og/work-law.jpg`);
  assert.match(meta.name('twitter:image:alt') || '', /المحامين|القانونية/);
  const homeMeta = parseMeta((await getPage('/')).text);
  assert.notEqual(meta.prop('og:image'), homeMeta.prop('og:image'), 'law page uses its own non-homepage OG image');
  const res = await fetch(base + '/assets/og/work-law.jpg');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /image\/jpeg/);
  const info = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
  assert.equal(info.width, 1200);
  assert.equal(info.height, 630);
  assert.ok(fs.statSync(path.join(DIST, 'assets/og/work-law.jpg')).size <= 60000, 'law OG optimized below 60 KB');
});

test('portfolio OG images are square-crop-safe 1200x630 JPEGs with essential content in the central 630x630 area', async () => {
  for (const id of WORK_ORDER) {
    const res = await fetch(base + `/assets/og/work-${id}.jpg`);
    assert.equal(res.status, 200, `work-${id} OG status`);
    assert.match(res.headers.get('content-type') || '', /image\/jpeg/);
    const buf = Buffer.from(await res.arrayBuffer());
    const info = await sharp(buf).metadata();
    assert.equal(info.width, 1200, `work-${id} width`);
    assert.equal(info.height, 630, `work-${id} height`);
    assert.equal(info.format, 'jpeg', `work-${id} format`);
    assert.ok(buf.length <= 60000, `work-${id} OG size ${buf.length}B`);

    const crop = await sharp(buf).extract({ left: 285, top: 0, width: 630, height: 630 }).raw().toBuffer({ resolveWithObject: true });
    const ch = crop.info.channels;
    let nonGreen = 0;
    for (let i = 0; i < crop.data.length; i += ch) {
      const d = Math.abs(crop.data[i] - 15) + Math.abs(crop.data[i + 1] - 81) + Math.abs(crop.data[i + 2] - 50);
      if (d > 90) nonGreen++;
    }
    assert.ok(nonGreen > 50000, `work-${id} central safe area has logo/artwork content (${nonGreen}px)`);
    const pixel = (x, y) => {
      const i = (y * crop.info.width + x) * ch;
      return [crop.data[i], crop.data[i + 1], crop.data[i + 2]];
    };
    for (const [x, y] of [[0, 0], [629, 0], [0, 629], [629, 629]]) {
      const [r, g, b] = pixel(x, y);
      const d = Math.abs(r - 15) + Math.abs(g - 81) + Math.abs(b - 50);
      assert.ok(d < 80, `work-${id} central square corner (${x},${y}) stays clean background`);
    }
  }
});

test('Open Graph preview images are 1200x630, unique, HTTPS-addressable and not favicons', async () => {
  const hashes = new Map();
  for (const route of ROUTES) {
    const { text } = await getPage(route.url);
    const meta = parseMeta(text);
    const ogUrl = meta.prop('og:image');
    assert.match(ogUrl, /^https:\/\/raqeem-website\.pages\.dev\/assets\/og\/[a-z0-9-]+\.jpg$/);
    assert.doesNotMatch(ogUrl, /Icon\.png|logo|favicon/i, 'favicon/logo must not be used as OG image');
    assert.equal(meta.name('twitter:image'), ogUrl);
    const localPath = ogUrl.replace(SITE_URL, '');
    const res = await fetch(base + localPath);
    assert.equal(res.status, 200, `OG image ${localPath}`);
    assert.match(res.headers.get('content-type') || '', /image\/jpeg/);
    const buf = Buffer.from(await res.arrayBuffer());
    const info = await sharp(buf).metadata();
    assert.equal(info.width, 1200, `${localPath} width`);
    assert.equal(info.height, 630, `${localPath} height`);
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    assert.ok(!hashes.has(hash), `OG image duplicate for ${route.url} and ${hashes.get(hash)}`);
    hashes.set(hash, route.url);
  }
});

test('structured data is valid JSON-LD with Organization, WebSite, Service and BreadcrumbList as applicable', async () => {
  for (const route of ROUTES) {
    const { text } = await getPage(route.url);
    const { blocks, nodes } = parseJsonLd(text);
    assert.ok(blocks.length >= 1, `${route.url} has JSON-LD`);
    for (const block of blocks) assert.equal(block['@context'], 'https://schema.org');
    const types = nodes.map((n) => n['@type']);
    assert.ok(types.includes('Organization'), `${route.url} Organization`);
    if (route.url === '/' || route.url === '/privacy/' || route.url.startsWith('/services/') || route.url.startsWith('/work/')) {
      assert.ok(types.includes('WebSite'), `${route.url} WebSite`);
    }
    if (route.url.startsWith('/services/')) {
      assert.ok(types.includes('Service'), `${route.url} Service`);
      const svc = nodes.find((n) => n['@type'] === 'Service');
      assert.equal(svc.url, `${SITE_URL}${route.url}`);
      assert.equal(svc.provider['@id'], `${SITE_URL}/#organization`);
      assert.ok(svc.name && svc.description);
      assert.ok(!('offers' in svc), 'no invented prices/offers');
    }
    if (route.url.startsWith('/work/')) {
      assert.ok(types.includes('CollectionPage'), `${route.url} CollectionPage`);
    }
    if (route.url !== '/') {
      assert.ok(types.includes('BreadcrumbList'), `${route.url} BreadcrumbList`);
      const bc = nodes.find((n) => n['@type'] === 'BreadcrumbList');
      assert.ok(Array.isArray(bc.itemListElement) && bc.itemListElement.length >= 2);
      for (const item of bc.itemListElement) {
        assert.match(item.item, /^https:\/\/raqeem-website\.pages\.dev\//);
        assert.ok(item.name && item.position >= 1);
      }
    }
    // No fabricated trust signals
    const raw = JSON.stringify(blocks);
    assert.doesNotMatch(raw, /aggregateRating|review|priceRange|streetAddress|postalCode/i);

    // Every @id reference resolves inside the page graph (no dangling WebSite/Organization refs)
    const definedIds = new Set(nodes.map((n) => n['@id']).filter(Boolean));
    const referencedIds = [...raw.matchAll(/"@id"\s*:\s*"([^"]+)"/g)].map((m) => m[1]);
    for (const id of referencedIds) {
      assert.ok(definedIds.has(id), `${route.url} unresolved @id ${id}`);
    }
  }
});

test('homepage raw HTML exposes crawlable links to every work category', () => {
  const home = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  for (const id of WORK_ORDER) {
    assert.ok(home.includes(`href="/work/${id}/"`), `raw home HTML links /work/${id}/`);
  }
  assert.match(home, /<noscript>[\s\S]*href="\/work\/law\/"[\s\S]*<\/noscript>/, 'crawlable fallback links live in noscript');
});

test('official domain consistency and obsolete GitHub Pages duplicate files', () => {
  assert.equal(SITE_URL, 'https://raqeem-website.pages.dev');
  assert.ok(!fs.existsSync(path.join(ROOT, 'CNAME')), 'obsolete CNAME removed');
  assert.ok(!fs.existsSync(path.join(ROOT, '.github/workflows/pages.yml')), 'obsolete GitHub Pages workflow removed');

  const deployable = [
    'index.html',
    'privacy/index.html',
    '404.html',
    'sitemap.xml',
    'robots.txt',
    '_redirects',
    'site.webmanifest',
    'assets/js/analytics.js',
    'assets/js/analytics-config.js',
    ...ROUTES.filter((r) => r.url !== '/' && r.url !== '/privacy/').map((r) => r.url.slice(1) + 'index.html')
  ];
  for (const rel of deployable) {
    const text = fs.readFileSync(path.join(DIST, rel), 'utf8');
    assert.doesNotMatch(text, /raqeem\.work\.gd/i, `${rel} contains obsolete domain`);
  }
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /SITE_URL=https:\/\/raqeem\.work\.gd/);
  assert.match(readme, /Official primary domain.*raqeem-website\.pages\.dev/i);
});

test('SITE_URL override updates dist output consistently, reverts cleanly and never rewrites source pages', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raqeem-siteurl-'));
  try {
    fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'privacy'), { recursive: true });
    for (const f of ['build.mjs', 'site-data.mjs']) {
      fs.copyFileSync(path.join(ROOT, 'tools', f), path.join(tmp, 'tools', f));
    }
    for (const f of ['portfolio-data.js', 'portfolio-opt.js']) {
      fs.copyFileSync(path.join(ROOT, 'assets', 'js', f), path.join(tmp, 'assets', 'js', f));
    }
    for (const f of ['index.html', '_headers', '_redirects']) {
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    fs.copyFileSync(path.join(ROOT, 'privacy', 'index.html'), path.join(tmp, 'privacy', 'index.html'));
    const sourceIndexBefore = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
    const sourcePrivacyBefore = fs.readFileSync(path.join(tmp, 'privacy', 'index.html'), 'utf8');

    const run = (siteUrl) => execFileSync(process.execPath, [path.join(tmp, 'tools', 'build.mjs')], {
      cwd: tmp,
      env: { ...process.env, SITE_URL: siteUrl },
      stdio: 'pipe'
    });
    const staging = 'https://staging.example.test';
    run(staging);
    for (const rel of ['index.html', 'privacy/index.html', 'work/law/index.html', 'services/visual-identity/index.html', 'sitemap.xml', 'robots.txt']) {
      const text = fs.readFileSync(path.join(tmp, 'dist', rel), 'utf8');
      assert.ok(text.includes(staging), `dist/${rel} uses overridden SITE_URL`);
      assert.ok(!text.includes('raqeem-website.pages.dev'), `dist/${rel} has no stale official domain`);
    }
    assert.equal(fs.readFileSync(path.join(tmp, 'index.html'), 'utf8'), sourceIndexBefore, 'build does not rewrite source index.html');
    assert.equal(fs.readFileSync(path.join(tmp, 'privacy', 'index.html'), 'utf8'), sourcePrivacyBefore, 'build does not rewrite source privacy page');

    run(SITE_URL);
    for (const rel of ['index.html', 'privacy/index.html', 'work/law/index.html', 'robots.txt']) {
      const text = fs.readFileSync(path.join(tmp, 'dist', rel), 'utf8');
      assert.ok(text.includes(SITE_URL), `dist/${rel} reverts to official SITE_URL`);
      assert.ok(!text.includes(staging), `dist/${rel} has no stale staging domain`);
    }
    assert.equal(fs.readFileSync(path.join(tmp, 'index.html'), 'utf8'), sourceIndexBefore, 'source index.html still unchanged after rebuild');
    assert.equal(fs.readFileSync(path.join(tmp, 'privacy', 'index.html'), 'utf8'), sourcePrivacyBefore, 'source privacy page still unchanged after rebuild');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('service pages have distinct, substantive verified copy', async () => {
  const seenParagraphs = new Map();
  for (const service of SERVICES) {
    const { text } = await getPage(`/services/${service.slug}/`);
    const main = (text.match(/<main[\s\S]*?<\/main>/i) || [''])[0]
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    assert.ok(main.length >= 500, `${service.slug} has substantive copy (${main.length})`);
    const mainHtml = (text.match(/<main[\s\S]*?<\/main>/i) || [''])[0];
    const paragraphs = [...mainHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((p) => p.length >= 80);
    for (const p of paragraphs) {
      assert.ok(!seenParagraphs.has(p), `${service.slug} duplicates paragraph from ${seenParagraphs.get(p)}`);
      seenParagraphs.set(p, service.slug);
    }
  }
});

test('all internal links and assets across pages resolve (no broken links)', async () => {
  const pages = [...ROUTES.map((r) => r.url), '/404.html'];
  const checked = new Map();
  const failures = [];
  for (const url of pages) {
    const res = await fetch(base + url);
    const text = await res.text();
    for (const raw of collectUrls(text)) {
      let target;
      try {
        target = new URL(raw, base + url);
      } catch { continue; }
      if (target.origin !== base) continue;
      target.hash = '';
      const key = target.pathname;
      if (checked.has(key)) {
        if (checked.get(key) !== 200) failures.push(`${url} -> ${raw} (${checked.get(key)})`);
        continue;
      }
      const r = await fetch(base + key);
      checked.set(key, r.status);
      if (r.status !== 200) failures.push(`${url} -> ${raw} (${r.status})`);
    }
  }
  assert.deepEqual(failures, []);
  assert.ok(checked.size > 20, 'checked internal assets/pages');
});

test('sitemap.xml lists exactly the canonical indexable routes with absolute HTTPS URLs', async () => {
  const res = await fetch(base + '/sitemap.xml');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /xml/);
  const xml = await res.text();
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expected = ROUTES.map((r) => `${SITE_URL}${r.url}`);
  assert.deepEqual([...locs].sort(), [...expected].sort());
  assert.equal(new Set(locs).size, locs.length, 'no duplicate sitemap URLs');
  for (const loc of locs) {
    assert.match(loc, /^https:\/\//);
    const r = await fetch(loc.replace(SITE_URL, base));
    assert.equal(r.status, 200, `sitemap URL ${loc}`);
    assert.doesNotMatch(await r.text(), /name="robots" content="[^"]*noindex/);
  }
  assert.ok(!locs.some((l) => /404|sitemap|robots/.test(l)));
});

test('robots.txt is accessible and references the sitemap', async () => {
  const res = await fetch(base + '/robots.txt');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/plain/);
  const text = await res.text();
  assert.match(text, /User-agent:\s*\*/);
  assert.match(text, /Allow:\s*\//);
  assert.match(text, new RegExp(`Sitemap:\\s*${SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/sitemap\\.xml`));
});

test('custom 404 page is branded, noindex and served with HTTP 404', async () => {
  const res = await fetch(base + '/this-page-does-not-exist/');
  assert.equal(res.status, 404);
  assert.match(res.headers.get('content-type') || '', /text\/html/);
  const text = await res.text();
  const meta = parseMeta(text);
  assert.equal(meta.title, 'الصفحة غير موجودة | رقيم');
  assert.match(meta.name('robots') || '', /noindex/);
  assert.match(text, /<h1[^>]*>لم نعثر على هذه الصفحة\.<\/h1>/);
  assert.ok(meta.canonical === undefined, '404 has no canonical');
  assert.match(text, /href="\/"/);
  assert.ok(fs.existsSync(path.join(DIST, '404.html')));
});

test('redirects return 301 with the expected targets', async () => {
  const expected = [
    ['/index.html', '/'],
    ['/privacy', '/privacy/'],
    ['/work', '/#work'],
    ['/work/', '/#work'],
    ['/services', '/#services'],
    ['/services/', '/#services']
  ];
  for (const [from, to] of expected) {
    const res = await fetch(base + from, { redirect: 'manual' });
    assert.equal(res.status, 301, `${from} status`);
    assert.equal(res.headers.get('location'), to, `${from} location`);
  }
});

test('path-specific cache rules are safe: HTML revalidates, config/CSS/JS update reliably, only hashed assets immutable', async () => {
  const cases = [
    ['/', 'public, max-age=0, must-revalidate'],
    ['/index.html', 'public, max-age=0, must-revalidate'],
    ['/work/law/', 'public, max-age=0, must-revalidate'],
    ['/services/visual-identity/', 'public, max-age=0, must-revalidate'],
    ['/privacy/', 'public, max-age=0, must-revalidate'],
    ['/404.html', 'public, max-age=0, must-revalidate'],
    ['/site.webmanifest', 'public, max-age=0, must-revalidate'],
    ['/sitemap.xml', 'public, max-age=0, must-revalidate'],
    ['/robots.txt', 'public, max-age=0, must-revalidate'],
    ['/assets/js/analytics-config.js', 'public, max-age=0, must-revalidate'],
    ['/assets/js/main.js', 'public, max-age=0, must-revalidate'],
    ['/assets/css/style.css', 'public, max-age=0, must-revalidate'],
    ['/assets/site/hero-720.webp', 'public, max-age=86400'],
    ['/assets/site/logo-03.webp', 'public, max-age=86400'],
    ['/assets/font/thmanya/desplay/woff2/thmanyahserifdisplay-Black.woff2', 'public, max-age=86400'],
    ['/assets/og/home.jpg', 'public, max-age=86400'],
    ['/assets/images/Home%20Page.png', 'public, max-age=86400'],
    ['/assets/icons/Icon.png', 'public, max-age=86400'],
    ['/assets/opt/9e14afdd93/full.webp', 'public, max-age=31536000, immutable']
  ];
  for (const [url, expected] of cases) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, `${url} status`);
    const cc = res.headers.get('cache-control');
    assert.equal(cc, expected, `${url} cache-control`);
    assert.ok(!cc.includes('604800'), `${url} not cached for 7 days`);
    assert.equal((cc.match(/max-age=/g) || []).length, 1, `${url} has a single max-age directive`);
  }
});

test('security headers, redirects, manifest and analytics integration are configured safely', async () => {
  const headersFile = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  for (const h of ['X-Content-Type-Options: nosniff', 'X-Frame-Options: SAMEORIGIN', 'Referrer-Policy: strict-origin-when-cross-origin', 'Permissions-Policy:', 'Strict-Transport-Security:', 'Content-Security-Policy:']) {
    assert.ok(headersFile.includes(h), `_headers has ${h}`);
  }
  assert.match(headersFile, /default-src 'self'/);
  assert.match(headersFile, /frame-ancestors 'self'/);
  assert.match(headersFile, /\/assets\/opt\/\*\s*\n\s+Cache-Control: public, max-age=31536000, immutable/);
  assert.match(headersFile, /\/assets\/site\/\*\s*\n\s+Cache-Control: public, max-age=86400/);
  assert.match(headersFile, /\/assets\/font\/\*\s*\n\s+Cache-Control: public, max-age=86400/);
  assert.doesNotMatch(headersFile, /\/assets\/js\/\*\s*\n\s+Cache-Control: public, max-age=604800/);
  assert.doesNotMatch(headersFile, /\/assets\/font\/\*\s*\n\s+Cache-Control: public, max-age=31536000, immutable/);
  assert.match(headersFile, /script-src 'self' https:\/\/www\.googletagmanager\.com/);
  assert.doesNotMatch(headersFile, /script-src[^;]*'unsafe-(inline|eval)'/);

  const res = await fetch(base + '/');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.match(res.headers.get('referrer-policy') || '', /strict-origin/);
  assert.ok(res.headers.get('permissions-policy'));
  assert.ok(res.headers.get('strict-transport-security'));

  const redirects = fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8');
  assert.match(redirects, /^\/index\.html \/ 301$/m);
  assert.match(redirects, /^\/privacy \/privacy\/ 301$/m);
  assert.match(redirects, /^\/work \/#work 301$/m);
  assert.match(redirects, /^\/services \/#services 301$/m);

  const manifestRes = await fetch(base + '/site.webmanifest');
  assert.equal(manifestRes.status, 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.lang, 'ar');
  assert.ok(manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    const r = await fetch(base + icon.src);
    assert.equal(r.status, 200, `manifest icon ${icon.src}`);
  }
  for (const icon of ['/assets/icons/Icon.png', '/assets/icons/apple-touch-icon.png']) {
    assert.equal((await fetch(base + icon)).status, 200, icon);
  }

  const configRes = await fetch(base + '/assets/js/analytics-config.js');
  assert.equal(configRes.status, 200);
  const config = await configRes.text();
  assert.match(config, /window\.RAQEEM_ANALYTICS_ID = "";/);
  const analytics = await (await fetch(base + '/assets/js/analytics.js')).text();
  for (const eventName of ['whatsapp_click', 'email_click', 'work_open', 'service_view', 'cta_click']) {
    assert.ok(analytics.includes(eventName), `analytics event ${eventName}`);
  }
  assert.ok(analytics.includes("if (!id || !/^G-[A-Z0-9]+$/i.test(id)) return;"), 'analytics guard');
  assert.ok(!/G-[A-Z0-9]{8,}/.test(fs.readFileSync(path.join(DIST, 'assets/js/analytics-config.js'), 'utf8')), 'no fabricated GA id');

  // No secrets committed in common env files
  assert.ok(!fs.existsSync(path.join(ROOT, '.env')));
  const indexText = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  assert.doesNotMatch(indexText, /vite|Vite \+ React/i);
});

test('legacy hash routes remain supported by main.js and work cards link to crawlable URLs', async () => {
  const mainJs = fs.readFileSync(path.join(ROOT, 'assets/js/main.js'), 'utf8');
  assert.match(mainJs, /data-work-id/);
  assert.match(mainJs, /'\/work\/' \+ cat\.id \+ '\/'/);
  assert.match(mainJs, /\^#work\\\//);
  assert.match(mainJs, /a\[data-work-id\], a\[href\^="#work\/"\]/);
  assert.match(mainJs, /location\.hash/);
  assert.match(mainJs, /addEventListener\('hashchange'/);
  assert.match(mainJs, /lastHandledRoute/);
  assert.match(mainJs, /openWorkRoute/);
  assert.match(mainJs, /\/work\/' \+ cat\.id \+ '\/'/);
});

test('production smoke-test readiness script passes against the local test server', async () => {
  const result = await runSmoke(base);
  assert.equal(result.ok, true, result.failures.join('\n'));
  assert.ok(result.checks.length > 50, 'smoke test performed comprehensive checks');
});
