/* ==========================================================================
   Production-readiness smoke test for a deployed Raqeem origin.
   Does NOT deploy anything.

   Usage:
     node tools/smoke.mjs
     node tools/smoke.mjs https://raqeem-website.pages.dev
     node tools/smoke.mjs http://127.0.0.1:8788   (local test server)

   The canonical/origin expectations always use SITE_URL (official pages.dev).
   ========================================================================== */

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  SITE_URL,
  BRAND,
  SEO,
  WORK_META,
  WORK_ORDER,
  SERVICES,
  PRIVACY_META,
  getRouteList
} from './site-data.mjs';

function metaContent(html, attr, value) {
  const re = new RegExp(`<meta\\s+[^>]*${attr}="${value}"[^>]*content="([^"]*)"`, 'i');
  const m = re.exec(html);
  return m ? m[1] : undefined;
}

async function get(url, opts = {}) {
  return fetch(url, { redirect: 'manual', ...opts });
}

export async function runSmoke(base = SITE_URL) {
  const origin = base.replace(/\/+$/, '');
  const failures = [];
  const checks = [];
  const check = (ok, label, detail = '') => {
    checks.push({ ok, label, detail });
    if (!ok) failures.push(`${label}${detail ? ' — ' + detail : ''}`);
  };

  const routes = getRouteList(WORK_ORDER.map((id) => ({ id })));
  const titles = new Map();

  for (const route of routes) {
    const res = await get(origin + route.url);
    const html = await res.text();
    check(res.status === 200, `status 200 ${route.url}`, `got ${res.status}`);
    check(res.headers.get('content-type')?.includes('text/html'), `html content-type ${route.url}`);
    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
    const title = titleMatch ? titleMatch[1].trim() : '';
    const canonical = /<link\s+[^>]*rel="canonical"[^>]*href="([^"]+)"/i.exec(html)?.[1];
    const ogUrl = metaContent(html, 'property', 'og:url');
    const ogImage = metaContent(html, 'property', 'og:image');
    const ogWidth = metaContent(html, 'property', 'og:image:width');
    const ogHeight = metaContent(html, 'property', 'og:image:height');
    const robots = metaContent(html, 'name', 'robots') || '';
    const verificationCount = (html.match(/<meta\s+name="google-site-verification"/gi) || []).length;
    const verification = metaContent(html, 'name', 'google-site-verification');
    check(title.length > 0, `title present ${route.url}`);
    check(!titles.has(title), `unique title ${route.url}`, titles.get(title));
    titles.set(title, route.url);
    check(canonical === `${SITE_URL}${route.url}`, `canonical ${route.url}`, String(canonical));
    check(ogUrl === `${SITE_URL}${route.url}`, `og:url ${route.url}`, String(ogUrl));
    check(verificationCount === 1, `single google-site-verification tag ${route.url}`, String(verificationCount));
    check(verification === SEO.verification, `google-site-verification token ${route.url}`, String(verification));
    check(/^https:\/\/raqeem-website\.pages\.dev\/assets\/og\/[a-z0-9-]+\.jpg$/.test(ogImage || ''), `og:image ${route.url}`, String(ogImage));
    check(ogWidth === '1200' && ogHeight === '630', `og:image dimensions ${route.url}`);
    check(/index,\s*follow/.test(robots) && !/noindex/.test(robots), `indexable robots ${route.url}`, robots);
    if (ogImage && ogImage.startsWith(SITE_URL)) {
      const img = await get(origin + ogImage.slice(SITE_URL.length));
      check(img.status === 200 && /image\/jpeg/.test(img.headers.get('content-type') || ''), `og image reachable ${route.url}`);
    }
  }

  // Sitemap and robots
  const sitemapRes = await get(origin + '/sitemap.xml');
  const sitemapXml = await sitemapRes.text();
  check(sitemapRes.status === 200, 'sitemap status 200', `got ${sitemapRes.status}`);
  for (const route of routes) {
    check(sitemapXml.includes(`<loc>${SITE_URL}${route.url}</loc>`), `sitemap contains ${route.url}`);
  }
  check(!sitemapXml.includes('404'), 'sitemap excludes 404');
  const sitemapTxtRes = await get(origin + '/sitemap.txt');
  const sitemapTxt = await sitemapTxtRes.text();
  check(sitemapTxtRes.status === 200, 'sitemap.txt status 200', `got ${sitemapTxtRes.status}`);
  check(/text\/plain/.test(sitemapTxtRes.headers.get('content-type') || ''), 'sitemap.txt text/plain', String(sitemapTxtRes.headers.get('content-type')));
  for (const route of routes) {
    check(sitemapTxt.split(/\r?\n/).includes(`${SITE_URL}${route.url}`), `sitemap.txt contains ${route.url}`);
  }
  const robotsRes = await get(origin + '/robots.txt');
  const robotsText = await robotsRes.text();
  check(robotsRes.status === 200, 'robots status 200');
  check(robotsText.includes(`Sitemap: ${SITE_URL}/sitemap.xml`), 'robots references sitemap');
  check(robotsText.includes(`Sitemap: ${SITE_URL}/sitemap.txt`), 'robots references sitemap.txt');

  // Security and cache headers on the home page
  const home = await get(origin + '/');
  const homeHeaders = home.headers;
  const csp = homeHeaders.get('content-security-policy') || '';
  check(csp.includes("default-src 'self'"), 'CSP default-src self');
  check(csp.includes('frame-ancestors'));
  check(!/script-src[^;]*'unsafe-inline'/.test(csp), 'CSP script-src has no unsafe-inline');
  check(!!homeHeaders.get('strict-transport-security'), 'HSTS header');
  check(homeHeaders.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options nosniff');
  check(homeHeaders.get('x-frame-options') === 'SAMEORIGIN', 'X-Frame-Options SAMEORIGIN');
  check(!!homeHeaders.get('permissions-policy'), 'Permissions-Policy header');
  check(homeHeaders.get('cache-control') === 'public, max-age=0, must-revalidate', 'HTML revalidates', String(homeHeaders.get('cache-control')));

  const assetChecks = [
    ['/assets/js/analytics-config.js', 'public, max-age=0, must-revalidate'],
    ['/assets/js/main.js', 'public, max-age=0, must-revalidate'],
    ['/assets/css/style.css', 'public, max-age=0, must-revalidate'],
    ['/assets/site/hero-720.webp', 'public, max-age=86400'],
    ['/assets/font/thmanya/desplay/woff2/thmanyahserifdisplay-Black.woff2', 'public, max-age=86400'],
    ['/assets/opt/9e14afdd93/full.webp', 'public, max-age=31536000, immutable']
  ];
  for (const [assetPath, expected] of assetChecks) {
    const r = await get(origin + assetPath);
    check(r.status === 200, `asset ${assetPath} status 200`, `got ${r.status}`);
    check(r.headers.get('cache-control') === expected, `cache ${assetPath}`, String(r.headers.get('cache-control')));
  }

  // Redirects
  const redirects = [
    ['/index.html', '/'],
    ['/privacy', '/privacy/'],
    ['/work', '/#work'],
    ['/work/', '/#work'],
    ['/services', '/#services'],
    ['/services/', '/#services']
  ];
  for (const [from, to] of redirects) {
    const r = await get(origin + from);
    check(r.status === 301, `301 ${from}`, `got ${r.status}`);
    check(r.headers.get('location') === to, `redirect target ${from}`, String(r.headers.get('location')));
  }

  // Branded 404
  const notFound = await get(origin + '/__smoke_missing_page__/');
  const nfHtml = await notFound.text();
  check(notFound.status === 404, 'unknown route returns 404', `got ${notFound.status}`);
  check(/noindex/.test(nfHtml), '404 is noindex');
  check(nfHtml.includes('لم نعثر على هذه الصفحة'), '404 is branded');

  // No obsolete custom-domain references in raw home HTML
  const homeHtml = await home.text();
  check(!homeHtml.includes('raqeem.work.gd'), 'home HTML has no obsolete custom domain');
  check(homeHtml.includes(SITE_URL), 'home HTML uses official domain');

  return { ok: failures.length === 0, checks, failures };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  const base = process.argv[2] || process.env.SMOKE_BASE_URL || SITE_URL;
  runSmoke(base).then((result) => {
    for (const c of result.checks) {
      if (!c.ok) console.error(`FAIL: ${c.label}${c.detail ? ' — ' + c.detail : ''}`);
    }
    if (result.ok) {
      console.log(`Smoke OK: ${result.checks.length} checks passed against ${base}`);
      process.exit(0);
    }
    console.error(`Smoke FAILED: ${result.failures.length} of ${result.checks.length} checks failed against ${base}`);
    process.exit(1);
  }).catch((err) => {
    console.error('Smoke error:', err.message);
    process.exit(1);
  });
}
