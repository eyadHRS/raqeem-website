import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer } from './helpers.mjs';
import { WORK_ORDER, SERVICES } from '../tools/site-data.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
const serverReady = { server: null, base: '' };
let puppeteer = null;
let browser = null;

before(async () => {
  if (!chromePath) return;
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('dist/ is missing; run "npm run build" before browser tests');
  }
  serverReady.server = await startServer(DIST);
  serverReady.base = serverReady.server.base;
  const mod = await import('puppeteer-core');
  puppeteer = mod.default;
  browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars']
  });
});

after(async () => {
  if (browser) await browser.close();
  if (serverReady.server) await serverReady.server.close();
});

const browserTest = (name, fn) => test(name, { skip: !chromePath ? 'No Chromium/Chrome executable found' : false }, fn);

async function newPage(viewport) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations.push(e.violatedDirective + ' ' + e.blockedURI);
    });
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  return { page, errors };
}

browserTest('home page functionality: work grid, overlay open/close, menu accessibility, legacy hash routes', async () => {
  const { page, errors } = await newPage({ width: 1440, height: 900 });
  const externalRequests = [];
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith(serverReady.base) && !u.startsWith('data:')) externalRequests.push(u);
  });

  await page.goto(serverReady.base + '/', { waitUntil: 'networkidle0' });
  // Below-fold work grid is initialized lazily when it approaches the viewport.
  assert.equal(await page.$$eval('#workList .work-item', (els) => els.length), 0, 'work grid deferred before scroll');
  await page.evaluate(() => document.querySelector('#work').scrollIntoView());
  await page.waitForFunction(() => document.querySelectorAll('#workList .work-item').length === 6, { timeout: 3000 });
  const items = await page.$$eval('#workList .work-item', (els) => els.length);
  assert.equal(items, 6, 'six portfolio categories rendered');

  const firstHref = await page.$eval('#workList .work-item__link', (a) => a.getAttribute('href'));
  assert.equal(firstHref, '/work/law/');

  // Open overlay from real href card under its canonical URL; no hash URL.
  await page.click('#workList .work-item__link');
  await page.waitForSelector('#project.is-open', { timeout: 3000 });
  assert.equal(await page.evaluate(() => location.pathname), '/work/law/');
  assert.equal(await page.evaluate(() => location.hash), '');
  assert.equal(await page.$eval('#projectTitle', (el) => el.textContent.trim()), 'محاماة');
  assert.equal(await page.$eval('#project', (el) => el.getAttribute('aria-hidden')), 'false');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#project').classList.contains('is-open') && location.pathname === '/', { timeout: 3000 });
  assert.equal(await page.$eval('#project', (el) => el.getAttribute('aria-hidden')), 'true');

  // Menu opens/closes with Escape and updates aria-expanded
  await page.click('#menuBtn');
  await page.waitForFunction(() => document.querySelector('#menuOverlay').classList.contains('is-open'));
  assert.equal(await page.$eval('#menuBtn', (el) => el.getAttribute('aria-expanded')), 'true');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#menuOverlay').classList.contains('is-open'));
  assert.equal(await page.$eval('#menuBtn', (el) => el.getAttribute('aria-expanded')), 'false');

  // Same-document hashchange updates legacy hash routes without reload and normalizes canonical URLs
  await page.evaluate(() => { location.hash = '#work/medical'; });
  await page.waitForFunction(() => document.querySelector('#project').classList.contains('is-open') && document.querySelector('#projectTitle').textContent.trim() === 'طبي', { timeout: 3000 });
  assert.equal(await page.evaluate(() => location.pathname), '/work/medical/');
  assert.equal(await page.evaluate(() => location.hash), '');
  await page.evaluate(() => { location.hash = '#work/carousels/0'; });
  await page.waitForFunction(() => document.querySelector('#projectTitle').textContent.trim() === 'كاروسيلات' && !!document.querySelector('.carousel'), { timeout: 3000 });
  assert.equal(await page.evaluate(() => location.pathname), '/work/carousels/');
  assert.equal(await page.evaluate(() => location.hash), '#work/carousels/0');

  // Below-fold process section is initialized lazily and renders its artwork
  assert.equal(await page.$$eval('#process .pstage__art img', (els) => els.length), 0, 'process art deferred before scroll');
  await page.evaluate(() => document.querySelector('#process').scrollIntoView());
  await page.waitForFunction(() => document.querySelectorAll('#process .pstage__art img').length === 5, { timeout: 3000 });

  // Legacy hash deep link still opens the overlay on a fresh load and normalizes to the canonical path
  await page.goto(serverReady.base + '/#work/medical', { waitUntil: 'networkidle0' });
  await page.waitForSelector('#project.is-open', { timeout: 3000 });
  assert.equal(await page.$eval('#projectTitle', (el) => el.textContent.trim()), 'طبي');
  assert.equal(await page.evaluate(() => location.pathname), '/work/medical/');
  assert.equal(await page.evaluate(() => location.hash), '');

  // Legacy carousel project hash (fresh document load, as a shared link would)
  await page.goto('about:blank');
  await page.goto(serverReady.base + '/#work/carousels/0', { waitUntil: 'networkidle0' });
  await page.waitForSelector('#project.is-open', { timeout: 3000 });
  assert.equal(await page.$eval('#projectTitle', (el) => el.textContent.trim()), 'كاروسيلات');
  assert.ok((await page.$('.carousel')) !== null);
  assert.equal(await page.evaluate(() => location.pathname), '/work/carousels/');
  assert.equal(await page.evaluate(() => location.hash), '#work/carousels/0');

  // Analytics disabled => no third-party requests, no gtag
  assert.deepEqual(externalRequests, [], 'no third-party requests while GA ID is unset');
  assert.equal(await page.evaluate(() => window.RAQEEM_ANALYTICS_ID), '');
  assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined');
  assert.deepEqual(errors, [], 'no console/page errors');
  assert.deepEqual(await page.evaluate(() => window.__cspViolations), [], 'no CSP violations');
  await page.close();
});

browserTest('law page navigation stays on the canonical URL, opens the actual law page, and shares metadata correctly', async () => {
  const { page, errors } = await newPage({ width: 1280, height: 900 });

  // Homepage card click opens the overlay while putting the browser on the canonical law URL.
  await page.goto(serverReady.base + '/', { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.querySelector('#work').scrollIntoView());
  await page.waitForSelector('#workList .work-item__link', { timeout: 3000 });
  await page.click('#workList .work-item__link');
  await page.waitForSelector('#project.is-open', { timeout: 3000 });
  assert.equal(await page.evaluate(() => location.pathname), '/work/law/');
  assert.equal(await page.evaluate(() => location.hash), '');

  // Reloading or sharing that URL serves the actual law page directly.
  await page.reload({ waitUntil: 'networkidle0' });
  assert.equal(new URL(page.url()).pathname, '/work/law/');
  assert.equal(await page.$eval('h1', (el) => el.textContent.trim()), 'محاماة');
  assert.equal(await page.$eval('link[rel="canonical"]', (el) => el.getAttribute('href')), 'https://raqeem-website.pages.dev/work/law/');
  assert.equal(await page.$eval('meta[property="og:url"]', (el) => el.getAttribute('content')), 'https://raqeem-website.pages.dev/work/law/');
  assert.equal(await page.$eval('meta[property="og:image"]', (el) => el.getAttribute('content')), 'https://raqeem-website.pages.dev/assets/og/work-law.jpg');
  assert.equal(await page.$eval('meta[name="twitter:image"]', (el) => el.getAttribute('content')), 'https://raqeem-website.pages.dev/assets/og/work-law.jpg');

  // Law page interactive-viewer CTA opens the overlay on home but normalizes back to canonical URL.
  await page.click('.archive-actions .btn');
  await page.waitForSelector('#project.is-open', { timeout: 3000 });
  await page.waitForFunction(() => location.pathname === '/work/law/' && location.hash === '', { timeout: 3000 });
  assert.equal(await page.$eval('#projectTitle', (el) => el.textContent.trim()), 'محاماة');

  // Direct canonical navigation serves the law page directly.
  await page.goto(serverReady.base + '/work/law/', { waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('h1', (el) => el.textContent.trim()), 'محاماة');
  assert.equal(new URL(page.url()).pathname, '/work/law/');

  assert.deepEqual(errors, [], 'no console/page errors');
  assert.deepEqual(await page.evaluate(() => window.__cspViolations), [], 'no CSP violations');
  await page.close();
});

browserTest('analytics enabled mode loads GA, tracks one event per click and remains CSP-compatible', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluateOnNewDocument(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__cspViolations.push(e.violatedDirective + ' ' + e.blockedURI);
    });
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.setRequestInterception(true);
  const gtRequests = [];
  page.on('request', (req) => {
    const u = req.url();
    if (u.endsWith('/assets/js/analytics-config.js')) {
      req.respond({ status: 200, contentType: 'application/javascript', headers: { 'cache-control': 'public, max-age=0, must-revalidate' }, body: 'window.RAQEEM_ANALYTICS_ID = "G-TEST123456";' });
      return;
    }
    if (u.startsWith('https://www.googletagmanager.com/')) {
      gtRequests.push(u);
      req.respond({ status: 200, contentType: 'application/javascript', body: '/* gtag stub */' });
      return;
    }
    req.continue();
  });
  await page.goto(serverReady.base + '/services/visual-identity/', { waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a');
      if (a && /wa\.me/.test(a.href)) e.preventDefault();
    }, true);
  });
  await page.click('a.btn[href*="wa.me"]');
  await new Promise((resolve) => setTimeout(resolve, 100));
  const data = await page.evaluate(() => {
    const entries = (window.dataLayer || []).map((args) => Array.from(args));
    return {
      id: window.RAQEEM_ANALYTICS_ID,
      hasGtag: typeof window.gtag === 'function',
      configs: entries.filter((e) => e[0] === 'config'),
      events: entries.filter((e) => e[0] === 'event'),
      csp: window.__cspViolations.slice()
    };
  });
  assert.equal(data.id, 'G-TEST123456');
  assert.ok(data.hasGtag);
  assert.ok(data.configs.some((c) => c[1] === 'G-TEST123456'));
  assert.ok(gtRequests.some((u) => u.includes('id=G-TEST123456')), 'GA script requested with configured ID');
  assert.equal(data.events.filter((e) => e[1] === 'service_view').length, 1, 'one service_view event');
  const wa = data.events.filter((e) => e[1] === 'whatsapp_click');
  assert.equal(wa.length, 1, 'one whatsapp_click event');
  assert.equal(wa[0][2].service_slug, 'visual-identity');
  assert.deepEqual(data.csp, [], 'no CSP violations');
  assert.deepEqual(errors, [], 'no console/page errors');
  await page.close();
});

browserTest('all routes render without horizontal overflow on mobile and desktop', async () => {
  const routes = [
    '/',
    ...SERVICES.map((s) => `/services/${s.slug}/`),
    ...WORK_ORDER.map((id) => `/work/${id}/`),
    '/privacy/'
  ];
  const { page, errors } = await newPage({ width: 390, height: 844 });

  for (const route of routes) {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(serverReady.base + route, { waitUntil: 'networkidle0' });
    const mobile = await page.evaluate(() => ({
      h1: document.querySelectorAll('h1').length,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth
    }));
    assert.equal(mobile.h1, 1, `${route} one h1 on mobile`);
    assert.ok(mobile.scrollWidth <= mobile.clientWidth + 1, `${route} mobile overflow: ${mobile.scrollWidth} > ${mobile.clientWidth}`);
    assert.ok(mobile.bodyScrollWidth <= mobile.clientWidth + 1, `${route} mobile body overflow`);
    assert.deepEqual(await page.evaluate(() => window.__cspViolations), [], `${route} mobile CSP violations`);

    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(serverReady.base + route, { waitUntil: 'networkidle0' });
    const desktop = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      cspViolations: window.__cspViolations.slice()
    }));
    assert.ok(desktop.scrollWidth <= desktop.clientWidth + 1, `${route} desktop overflow`);
    assert.deepEqual(desktop.cspViolations, [], `${route} desktop CSP violations`);
  }
  assert.deepEqual(errors, [], 'no console/page errors across routes');
  await page.close();
});

browserTest('work/service pages have crawlable content, 404 returns branded page, links work', async () => {
  const { page, errors } = await newPage({ width: 1280, height: 900 });

  await page.goto(serverReady.base + '/work/law/', { waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('h1', (el) => el.textContent.trim()), 'محاماة');
  const imgCount = await page.$$eval('.archive-grid img', (els) => els.length);
  assert.equal(imgCount, 15, 'law archive shows cover + 14 works');
  const lawOgImage = await page.$eval('.archive-grid img', (img) => img.currentSrc || img.src);
  assert.match(lawOgImage, /assets\/opt\/.*\.webp$/, 'optimized WebP used for portfolio work');

  await page.goto(serverReady.base + '/work/carousels/', { waitUntil: 'networkidle0' });
  const projects = await page.$$eval('.archive-card', (els) => els.length);
  assert.equal(projects, 12, 'carousel projects listed');

  await page.goto(serverReady.base + '/services/visual-identity/', { waitUntil: 'networkidle0' });
  assert.equal(await page.$eval('h1', (el) => el.textContent.trim()), 'الهوية البصرية');
  assert.ok((await page.$$eval('.related-links a', (els) => els.length)) >= 3);

  assert.deepEqual(errors, [], 'no console/page errors');
  assert.deepEqual(await page.evaluate(() => window.__cspViolations), [], 'no CSP violations');
  const response = await page.goto(serverReady.base + '/missing-page/', { waitUntil: 'networkidle0' });
  assert.equal(response.status(), 404);
  assert.match(await page.$eval('h1', (el) => el.textContent), /لم نعثر على هذه الصفحة/);
  await page.close();
});
