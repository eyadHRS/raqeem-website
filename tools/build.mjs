/* ==========================================================================
   Raqeem static site builder.
   Zero runtime dependencies. Run with: node tools/build.mjs

   Outputs a clean production site into dist/ (source files are never modified):
     dist/index.html
     dist/privacy/index.html
     dist/services/<slug>/index.html
     dist/work/<category>/index.html
     dist/<content-route>/index.html   (content/ collection, when present)
     dist/404.html
     dist/sitemap.xml
     dist/robots.txt
     dist/site.webmanifest
     dist/_headers
     dist/_redirects
     dist/assets/...
     dist/assets/js/analytics-config.js   (from GA_MEASUREMENT_ID env var)

   Optional env vars:
     SITE_URL                     default https://raqeem-website.pages.dev
     GA_MEASUREMENT_ID            e.g. G-XXXXXXXXXX (left empty = analytics off)
     GOOGLE_SITE_VERIFICATION     overrides the default Search Console token
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  SITE_URL,
  BRAND,
  OG,
  SEO,
  WORK_META,
  WORK_ORDER,
  SERVICES,
  STATIC_PAGES
} from './site-data.mjs';
import {
  DEFAULT_ROBOTS,
  esc,
  absUrl,
  normalizePath,
  truncateText,
  buildPageGraph,
  organizationNode,
  serviceNode,
  articleNode,
  creativeWorkNode,
  renderHead,
  renderMetaTags,
  renderJsonLd,
  parsePageMeta,
  hasSeoBlock,
  replaceSeoBlock,
  normalizeStaticHtml,
  buildSitemapXml,
  buildSitemapTxt,
  buildRobotsTxt,
  getLastmod,
  isPrivatePath,
  isIndexable,
  inferImageType,
  workEntries,
  getServiceImagePath,
  serviceListMarkup
} from './seo.mjs';
import { discoverContent } from './content.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const GA_ID = (process.env.GA_MEASUREMENT_ID || '').trim();
const GA_VALID = /^G-[A-Z0-9]{4,20}$/i.test(GA_ID) ? GA_ID : '';
if (GA_ID && !GA_VALID) console.warn('Ignoring invalid GA_MEASUREMENT_ID:', GA_ID);

/* ---------- Load existing portfolio data + optimized manifest ---------- */
const sandbox = { window: {} };
for (const file of ['assets/js/portfolio-data.js', 'assets/js/portfolio-opt.js']) {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: file });
}
const CATEGORIES = (sandbox.window.RAQEEM_PORTFOLIO && sandbox.window.RAQEEM_PORTFOLIO.categories) || [];
const OPT = (sandbox.window.RAQEEM_OPT && sandbox.window.RAQEEM_OPT.images) || {};
const BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/* ---------- Content collections (optional content/ folder) ---------- */
const CONTENT = discoverContent(ROOT);
for (const warning of CONTENT.warnings) console.warn('Content warning:', warning);
const CONTENT_ITEMS = CONTENT.items;

/* ---------- Helpers ---------- */
const urlPath = (p) => '/' + String(p).split('/').map(encodeURIComponent).join('/');

function routeOutput(routePath) {
  if (routePath === '/') return 'index.html';
  if (routePath.endsWith('/')) return routePath.slice(1) + 'index.html';
  return routePath.slice(1);
}

const REGISTRY = [];
function registerPage(entry) {
  const routePath = normalizePath(entry.routePath);
  const robots = entry.robots || DEFAULT_ROBOTS;
  const canonical = entry.canonical || absUrl(routePath);
  REGISTRY.push({
    ...entry,
    routePath,
    canonical,
    robots,
    indexable: isIndexable({ robots, canonical, routePath })
  });
}

function imageMarkup(obj, alt, { sizes = '(max-width: 699px) 88vw, (max-width: 1099px) 44vw, 30vw', eager = false } = {}) {
  const o = OPT[obj.src];
  const width = obj.w || (o && o.w) || '';
  const height = obj.h || (o && o.h) || '';
  const fallback = urlPath(obj.src);
  const loading = eager ? 'eager' : 'lazy';
  const priority = eager ? ' fetchpriority="high"' : '';
  if (!o) {
    return `<img src="${fallback}" alt="${esc(alt)}" width="${width}" height="${height}" loading="${loading}" decoding="async"${priority}>`;
  }
  const set = [];
  if (o.t400) set.push(urlPath(o.t400) + ' 400w');
  if (o.t800) set.push(urlPath(o.t800) + ' 800w');
  if (o.full && o.fw) set.push(urlPath(o.full) + ' ' + o.fw + 'w');
  const src = urlPath(o.t800 || o.full || obj.src);
  return `<picture><source type="image/webp" srcset="${set.join(', ')}" sizes="${sizes}"><img src="${fallback}" alt="${esc(alt)}" width="${width}" height="${height}" loading="${loading}" decoding="async"${priority}></picture>`;
}

function headerMarkup() {
  return `    <a class="skip-link" href="#main">تخطَّ إلى المحتوى</a>

    <!-- ===== Navigation ===== -->
    <header class="nav" id="nav">
        <div class="nav__inner">
            <a class="nav__brand" href="/" aria-label="رقيم — الرئيسية">
                <picture>
                    <source type="image/webp" srcset="/assets/site/logo-03.webp">
                    <img src="/assets/images/${encodeURIComponent('لوجو-03.png')}" alt="رقيم | Raqeem" width="164" height="40" fetchpriority="high">
                </picture>
            </a>
            <button class="nav__toggle" id="menuBtn" type="button" aria-expanded="false" aria-controls="menuOverlay">
                <span class="nav__toggle-txt nav__toggle-txt--open">القائمة</span>
                <span class="nav__toggle-txt nav__toggle-txt--close">إغلاق</span>
                <span class="nav__toggle-plus" aria-hidden="true"></span>
            </button>
        </div>
    </header>

    <!-- ===== Menu overlay ===== -->
    <div class="menu" id="menuOverlay" role="dialog" aria-modal="true" aria-label="قائمة التنقل" aria-hidden="true">
        <div class="menu__inner">
            <nav class="menu__nav" aria-label="التنقل الرئيسي">
                <ul class="menu__list">
                    <li class="menu__item"><a class="menu__link" href="/#hero"><span class="menu__num">01</span><span class="menu__text">الرئيسية</span></a></li>
                    <li class="menu__item"><a class="menu__link" href="/#work"><span class="menu__num">02</span><span class="menu__text">أعمالنا</span></a></li>
                    <li class="menu__item"><a class="menu__link" href="/#services"><span class="menu__num">03</span><span class="menu__text">خدماتنا</span></a></li>
                    <li class="menu__item"><a class="menu__link" href="/#about"><span class="menu__num">04</span><span class="menu__text">عن رقيم</span></a></li>
                    <li class="menu__item"><a class="menu__link" href="/#contact"><span class="menu__num">05</span><span class="menu__text">تواصل معنا</span></a></li>
                </ul>
            </nav>
            <div class="menu__foot">
                <div class="menu__contact">
                    <a href="mailto:${BRAND.email}">${BRAND.email}</a>
                    <a href="${BRAND.whatsapp}" target="_blank" rel="noopener noreferrer">${BRAND.phoneDisplay}</a>
                </div>
                <div class="menu__socials" aria-label="تابعنا على">
                    <a href="${BRAND.socials[0].url}" target="_blank" rel="noopener noreferrer" aria-label="انستغرام">Instagram</a>
                    <a href="${BRAND.socials[1].url}" target="_blank" rel="noopener noreferrer" aria-label="تيك توك">TikTok</a>
                    <a href="${BRAND.socials[2].url}" target="_blank" rel="noopener noreferrer" aria-label="فيسبوك">Facebook</a>
                    <a href="${BRAND.socials[3].url}" target="_blank" rel="noopener noreferrer" aria-label="لينكد إن">LinkedIn</a>
                </div>
            </div>
        </div>
    </div>`;
}

function footerMarkup(allServices) {
  const serviceLinks = serviceListMarkup(allServices, '                    ');
  return `    <footer class="footer">
        <div class="footer__top">
            <div class="footer__brand">
                <picture>
                    <source type="image/webp" srcset="/assets/site/logo-01.webp">
                    <img src="/assets/images/${encodeURIComponent('لوجو-01.png')}" alt="رقيم | Raqeem" width="200" height="150" loading="lazy">
                </picture>
                <p>رقيم شركة متخصصة في التصميم والتسويق الرقمي، تساعد العلامات التجارية على بناء حضور بصري احترافي ومؤثر.</p>
            </div>
            <nav class="footer__col" aria-label="روابط سريعة">
                <h3 class="footer__title">روابط سريعة</h3>
                <ul>
                    <li><a href="/#hero">الرئيسية</a></li>
                    <li><a href="/#work">أعمالنا</a></li>
                    <li><a href="/#services">خدماتنا</a></li>
                    <li><a href="/#about">عن رقيم</a></li>
                    <li><a href="/#contact">تواصل معنا</a></li>
                </ul>
            </nav>
            <nav class="footer__col" aria-label="خدماتنا">
                <h3 class="footer__title">خدماتنا</h3>
                <ul>
${serviceLinks}
                </ul>
            </nav>
            <div class="footer__col">
                <h3 class="footer__title">تواصل</h3>
                <ul class="footer__contact">
                    <li><a href="mailto:${BRAND.email}">${BRAND.email}</a></li>
                    <li><a class="footer__phone" href="${BRAND.whatsapp}" target="_blank" rel="noopener noreferrer">${BRAND.phoneDisplay}</a></li>
                </ul>
                <div class="footer__socials" aria-label="تابعنا على">
                    <a href="${BRAND.socials[0].url}" target="_blank" rel="noopener noreferrer">Instagram</a>
                    <a href="${BRAND.socials[1].url}" target="_blank" rel="noopener noreferrer">TikTok</a>
                    <a href="${BRAND.socials[2].url}" target="_blank" rel="noopener noreferrer">Facebook</a>
                    <a href="${BRAND.socials[3].url}" target="_blank" rel="noopener noreferrer">LinkedIn</a>
                </div>
            </div>
        </div>
        <div class="footer__bottom">
            <p>© <span id="year">2026</span> رقيم | Raqeem — جميع الحقوق محفوظة.</p>
            <p class="footer__legal"><a href="/privacy/">سياسة الخصوصية</a></p>
        </div>
    </footer>

    <!-- ===== Scripts (deferred, non-blocking) ===== -->
    <script src="/assets/js/vendor/lenis.min.js" defer></script>
    <script src="/assets/js/main.js" defer></script>
    <script src="/assets/js/analytics-config.js" defer></script>
    <script src="/assets/js/analytics.js" defer></script>`;
}

function ctaMarkup() {
  return `        <section class="cta" id="contact" aria-labelledby="cta-title">
            <div class="cta__inner">
                <p class="cta__kicker">06 — تواصل</p>
                <h2 class="cta__title" id="cta-title">لنبدأ العمل على مشروعك.</h2>
                <div class="cta__actions">
                    <a class="btn btn--light" href="${BRAND.whatsapp}" target="_blank" rel="noopener noreferrer">راسلنا على واتساب</a>
                    <a class="cta__email" href="mailto:${BRAND.email}">${BRAND.email}</a>
                </div>
            </div>
        </section>`;
}

function breadcrumbsMarkup(items) {
  const parts = [];
  items.forEach((it, i) => {
    if (i > 0) parts.push('<span class="breadcrumbs__sep" aria-hidden="true">/</span>');
    if (it.url && it.path) parts.push(`<a href="${esc(it.path)}">${esc(it.name)}</a>`);
    else parts.push(`<span aria-current="page">${esc(it.name)}</span>`);
  });
  return `<nav class="breadcrumbs" aria-label="مسار التنقل">${parts.join('')}</nav>`;
}

let ALL_SERVICES = [];

function pageShell({ headHtml, mainHtml }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
${headHtml}
</head>

<body>
${headerMarkup()}

${mainHtml}

${footerMarkup(ALL_SERVICES)}
</body>
</html>
`;
}

const homeCrumb = { name: 'الرئيسية', path: '/', url: absUrl('/') };

/* ---------- Static hand-written pages (home, privacy, ...) ---------- */
function processStaticPage(page) {
  const srcPath = path.join(ROOT, page.source);
  if (!fs.existsSync(srcPath)) return;
  let html = fs.readFileSync(srcPath, 'utf8');

  // Keep source pages on the configured production origin in dist only.
  const canonicalMatch = /<link\s+rel="canonical"\s+href="(https?:\/\/[^/"]+)/i.exec(html);
  const previous = canonicalMatch ? canonicalMatch[1] : 'https://raqeem-website.pages.dev';
  if (previous !== SITE_URL) html = html.split(previous).join(SITE_URL);

  const routePath = normalizePath(page.path);
  const canonical = absUrl(routePath);
  const crumbs = routePath === '/'
    ? null
    : [
        homeCrumb,
        { name: page.crumbName || page.title.split('|')[0].trim(), path: routePath, url: canonical }
      ];
  const graph = buildPageGraph({
    pageUrl: canonical,
    title: page.title,
    description: page.description,
    ogImagePath: page.ogImage,
    webPageType: page.webPageType || 'WebPage',
    breadcrumbs: crumbs
  });
  const meta = {
    title: page.title,
    description: page.description,
    canonicalPath: routePath,
    canonical,
    ogImagePath: page.ogImage,
    ogWidth: page.ogWidth || OG.width,
    ogHeight: page.ogHeight || OG.height,
    ogAlt: page.ogAlt,
    ogType: page.ogType || 'website',
    robots: page.robots || DEFAULT_ROBOTS
  };

  if (hasSeoBlock(html, 'meta')) {
    html = replaceSeoBlock(html, 'meta', (indent) => renderMetaTags({ ...meta, indent }));
  } else {
    html = normalizeStaticHtml(html, {
      ...meta,
      language: SEO.language,
      direction: SEO.direction
    }, graph);
  }
  if (hasSeoBlock(html, 'jsonld')) {
    html = replaceSeoBlock(html, 'jsonld', (indent) => renderJsonLd(graph, indent));
  } else if (hasSeoBlock(html, 'meta')) {
    html = html.replace(/<\/head>/i, () => `\n${renderJsonLd(graph)}\n</head>`);
  }
  if (hasSeoBlock(html, 'footer-services')) {
    html = replaceSeoBlock(html, 'footer-services', (indent) => serviceListMarkup(ALL_SERVICES, indent));
  }
  // Remove the legacy manual verification marker if it still exists in a source file.
  html = html.replace(/[ \t]*<!--\s*google-site-verification\s*-->\s*/g, '');

  const out = path.join(DIST, page.output || routeOutput(routePath));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html, 'utf8');

  registerPage({
    routePath,
    output: page.output || routeOutput(routePath),
    title: page.title,
    description: page.description,
    canonical,
    robots: meta.robots,
    ogImagePath: page.ogImage,
    sourceFiles: page.sourceFiles || [page.source],
    lastmod: getLastmod(ROOT, page.sourceFiles || [page.source], page.lastmod || null),
    type: 'static'
  });
}

/* ---------- Category pages ---------- */
function buildWorkPage(entry, orderIndex, allWorkEntries) {
  const { id, cat, meta, ogImagePath } = entry;
  const canonicalPath = `/work/${id}/`;
  const canonical = absUrl(canonicalPath);
  const crumbs = [
    homeCrumb,
    { name: 'أعمالنا', path: '/#work', url: absUrl('/') + '#work' },
    { name: cat.title, path: canonicalPath, url: canonical }
  ];
  const graph = buildPageGraph({
    pageUrl: canonical,
    title: meta.title,
    description: meta.description,
    ogImagePath,
    webPageType: 'CollectionPage',
    breadcrumbs: crumbs
  });

  let grid = '';
  let countText = '';
  if (cat.type === 'carousel') {
    countText = `${cat.projects.length} مشروع`;
    const cards = cat.projects.map((proj, idx) => {
      const img = imageMarkup(proj.cover, `${proj.title} — ${meta.imageAlt}`, { sizes: '(max-width: 699px) 88vw, (max-width: 1099px) 44vw, 30vw', eager: idx === 0 });
      return `                    <article class="archive-card">
                        <a class="archive-card__link" href="/#work/${cat.id}/${idx}" data-analytics-event="work_project_open" data-category="${cat.id}" data-project="${esc(proj.title)}" aria-label="فتح مشروع ${esc(proj.title)}">
                            <figure class="archive-card__media">${img}</figure>
                            <div class="archive-card__info">
                                <h2 class="archive-card__title">${esc(proj.title)}</h2>
                                <span class="archive-card__meta">${String(proj.slides.length).padStart(2, '0')} شرائح</span>
                            </div>
                        </a>
                    </article>`;
    }).join('\n');
    grid = `                    <div class="archive-grid archive-grid--cards">\n${cards}\n                    </div>`;
  } else {
    const items = [cat.cover].concat(cat.works || []);
    countText = `${items.length} عمل`;
    const cards = items.map((work, i) => {
      const alt = i === 0 ? `${meta.imageAlt} — الواجهة` : `${meta.imageAlt} — عمل ${i}`;
      const img = imageMarkup(work, alt, { sizes: '(max-width: 699px) 88vw, (max-width: 1099px) 44vw, 30vw', eager: i === 0 });
      return `                    <figure class="archive-grid__item">${img}</figure>`;
    }).join('\n');
    grid = `                    <div class="archive-grid">\n${cards}\n                    </div>`;
  }

  const otherWorks = allWorkEntries
    .filter((e) => e.id !== id)
    .map((e) => {
      const desc = String(e.meta.ogAlt || e.meta.title).replace(/^رقيم\s*\|\s*/, '');
      return `                        <li><a href="/work/${e.id}/">${esc(e.cat.title)} — ${esc(desc)}</a></li>`;
    })
    .join('\n');

  const mainHtml = `    <main id="main">
        <section class="legal" id="work-category">
            ${breadcrumbsMarkup(crumbs)}
            <header class="legal__head">
                <p class="section-kicker">أعمالنا — ${String(orderIndex + 1).padStart(2, '0')}</p>
                <h1 class="legal__title">${esc(cat.title)}</h1>
                <p class="legal__lead" data-bidi>${esc(meta.intro)}</p>
                <p class="legal__updated">${esc(countText)}</p>
            </header>
            <div class="legal__body legal__body--wide">
                <div class="archive-actions">
                    <a class="btn" href="/#work/${cat.id}">استعرض في العارض التفاعلي</a>
                    <a class="link-arrow" href="/#work"><span>كل الأعمال</span><span class="link-arrow__line" aria-hidden="true"></span></a>
                </div>
${grid}
                <section class="legal__section">
                    <h2 class="legal__heading">تصنيفات أخرى من أعمالنا</h2>
                    <ul class="related-links">
${otherWorks}
                    </ul>
                </section>
            </div>
        </section>
${ctaMarkup()}
    </main>`;

  const headHtml = renderHead({
    title: meta.title,
    description: meta.description,
    canonicalPath,
    canonical,
    ogImagePath,
    ogAlt: meta.ogAlt,
    jsonLdData: graph
  });

  const dir = path.join(DIST, 'work', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pageShell({ headHtml, mainHtml }), 'utf8');

  registerPage({
    routePath: canonicalPath,
    output: `work/${id}/index.html`,
    title: meta.title,
    description: meta.description,
    canonical,
    robots: DEFAULT_ROBOTS,
    ogImagePath,
    sourceFiles: ['tools/site-data.mjs', 'assets/js/portfolio-data.js'],
    lastmod: getLastmod(ROOT, ['tools/site-data.mjs', 'assets/js/portfolio-data.js'], entry.lastmod || null),
    type: 'work'
  });
}

/* ---------- Service pages ---------- */
function buildServicePage(service, index) {
  const canonicalPath = `/services/${service.slug}/`;
  const canonical = service.canonical || absUrl(canonicalPath);
  const ogImagePath = service.ogImage || getServiceImagePath(service, ROOT);
  const pageUrl = canonical;
  const crumbs = [
    homeCrumb,
    { name: 'خدماتنا', path: '/#services', url: absUrl('/') + '#services' },
    { name: service.name, path: canonicalPath, url: canonical }
  ];
  const mainEntity = serviceNode(service, pageUrl, ogImagePath);
  const graph = buildPageGraph({
    pageUrl,
    title: service.title,
    description: service.description,
    ogImagePath,
    webPageType: 'WebPage',
    breadcrumbs: crumbs,
    mainEntity
  });

  const sectionsHtml = (service.sections || []).map((sec) => {
    const paragraphs = (sec.paragraphs || []).map((p) => `                    <p data-bidi>${esc(p)}</p>`).join('\n');
    const list = sec.list && sec.list.length
      ? `\n                    <ul>\n${sec.list.map((li) => `                        <li data-bidi>${esc(li)}</li>`).join('\n')}\n                    </ul>`
      : '';
    const heading = sec.heading ? `                    <h2 class="legal__heading">${esc(sec.heading)}</h2>\n` : '';
    return `                <section class="legal__section">
${heading}${paragraphs}${list}
                </section>`;
  }).join('\n');

  const relatedWorks = (service.relatedWorks || [])
    .filter((id) => BY_ID[id])
    .map((id) => {
      const meta = WORK_META[id] || {
        ogAlt: `رقيم | أعمال ${BY_ID[id].title}`,
        title: `${BY_ID[id].title} | رقيم`
      };
      const desc = String(meta.ogAlt || meta.title).replace(/^رقيم\s*\|\s*/, '');
      return `                        <li><a href="/work/${id}/">${esc(BY_ID[id].title)} — ${esc(desc)}</a></li>`;
    })
    .join('\n');

  const otherServices = ALL_SERVICES
    .filter((s) => s.slug !== service.slug)
    .map((s) => `                        <li><a href="/services/${s.slug}/">${esc(s.name)}</a></li>`)
    .join('\n');

  const leadHtml = service.lead
    ? `\n                <p class="legal__lead" data-bidi>${esc(service.lead)}</p>`
    : '';

  const relatedWorksHtml = relatedWorks
    ? `                <section class="legal__section">
                    <h2 class="legal__heading">أعمال ذات صلة</h2>
                    <ul class="related-links">
${relatedWorks}
                    </ul>
                </section>
`
    : '';
  const otherServicesHtml = otherServices
    ? `                <section class="legal__section">
                    <h2 class="legal__heading">خدمات أخرى</h2>
                    <ul class="related-links">
${otherServices}
                    </ul>
                </section>
`
    : '';

  const mainHtml = `    <main id="main">
        <section class="legal" id="service">
            ${breadcrumbsMarkup(crumbs)}
            <header class="legal__head">
                <p class="section-kicker">خدماتنا — ${String(index + 1).padStart(2, '0')}</p>
                <h1 class="legal__title">${esc(service.name)}</h1>${leadHtml}
            </header>
            <div class="legal__body">
${sectionsHtml}
${relatedWorksHtml}${otherServicesHtml}            </div>
        </section>
${ctaMarkup()}
    </main>`;

  const headHtml = renderHead({
    title: service.title,
    description: service.description,
    canonicalPath,
    canonical,
    ogImagePath,
    ogWidth: service.ogImageWidth || OG.width,
    ogHeight: service.ogImageHeight || OG.height,
    ogAlt: service.ogAlt,
    robots: service.robots || DEFAULT_ROBOTS,
    jsonLdData: graph
  });

  const dir = path.join(DIST, 'services', service.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pageShell({ headHtml, mainHtml }), 'utf8');

  registerPage({
    routePath: canonicalPath,
    output: `services/${service.slug}/index.html`,
    title: service.title,
    description: service.description,
    canonical,
    robots: service.robots || DEFAULT_ROBOTS,
    ogImagePath,
    sourceFiles: service.sourceFiles || ['tools/site-data.mjs'],
    lastmod: getLastmod(ROOT, service.sourceFiles || ['tools/site-data.mjs'], service.lastmodExplicit || null),
    type: 'service'
  });
}

/* ---------- Future content pages + hubs (content/ collection) ---------- */
function contentServiceToService(item) {
  return {
    slug: item.slug,
    name: item.name,
    title: item.title,
    description: item.description,
    ogAlt: item.ogAlt,
    lead: item.lead || item.description,
    sections: item.sections,
    relatedWorks: item.relatedWorks,
    ogImage: item.ogImage,
    ogImageWidth: item.ogImageWidth,
    ogImageHeight: item.ogImageHeight,
    robots: item.robots,
    canonical: item.canonical,
    sourceFiles: [item.sourceFile],
    lastmodExplicit: item.dateModified || item.datePublished || null,
    displayTitle: item.displayTitle
  };
}

function renderContentSections(sections) {
  return (sections || []).map((sec) => {
    const heading = sec.heading ? `                    <h2 class="legal__heading">${esc(sec.heading)}</h2>\n` : '';
    const paragraphs = (sec.paragraphs || []).map((p) => `                    <p data-bidi>${esc(p)}</p>`).join('\n');
    const list = sec.list && sec.list.length
      ? `\n                    <ul>\n${sec.list.map((li) => `                        <li data-bidi>${esc(li)}</li>`).join('\n')}\n                    </ul>`
      : '';
    return `                <section class="legal__section">
${heading}${paragraphs}${list}
                </section>`;
  }).join('\n');
}

function hubInfo(type) {
  if (type === 'article') {
    return { routePath: '/articles/', title: 'المقالات | رقيم', label: 'المقالات', kicker: 'مقالات' };
  }
  if (type === 'project') {
    return { routePath: '/projects/', title: 'المشاريع | رقيم', label: 'المشاريع', kicker: 'مشاريع' };
  }
  return null;
}

function contentItemsForType(type) {
  return CONTENT_ITEMS.filter((item) => item.type === type && !item.noindex && !item.isDraft);
}

function buildContentHub(type, allSameType) {
  const hub = hubInfo(type);
  if (!hub) return false;
  const publicItems = contentItemsForType(type);
  if (!publicItems.length) return false;

  const titles = publicItems.slice(0, 3).map((it) => it.displayTitle).join('، ');
  const description = truncateText(type === 'article'
    ? `مقالات وموارد من رقيم حول التصميم والتسويق الرقمي: ${titles}.`
    : `مشاريع مختارة من أعمال رقيم في التصميم والتسويق الرقمي: ${titles}.`, 158);
  const canonical = absUrl(hub.routePath);
  const crumbs = [
    homeCrumb,
    { name: hub.label, path: hub.routePath, url: canonical }
  ];
  const graph = buildPageGraph({
    pageUrl: canonical,
    title: hub.title,
    description,
    ogImagePath: SEO.defaultOgImage,
    webPageType: 'CollectionPage',
    breadcrumbs: crumbs
  });

  const links = publicItems.map((item) => {
    const excerpt = truncateText(item.description, 120);
    return `                        <li><a href="${esc(item.routePath)}">${esc(item.displayTitle)} — ${esc(excerpt)}</a></li>`;
  }).join('\n');

  const mainHtml = `    <main id="main">
        <section class="legal" id="content-hub">
            ${breadcrumbsMarkup(crumbs)}
            <header class="legal__head">
                <p class="section-kicker">${esc(hub.kicker)}</p>
                <h1 class="legal__title">${esc(hub.label)}</h1>
                <p class="legal__lead" data-bidi>${esc(description)}</p>
            </header>
            <div class="legal__body">
                <section class="legal__section">
                    <h2 class="legal__heading">${esc(hub.label)}</h2>
                    <ul class="related-links">
${links}
                    </ul>
                </section>
            </div>
        </section>
${ctaMarkup()}
    </main>`;

  const headHtml = renderHead({
    title: hub.title,
    description,
    canonicalPath: hub.routePath,
    canonical,
    ogImagePath: SEO.defaultOgImage,
    ogAlt: hub.title,
    jsonLdData: graph
  });

  const output = routeOutput(hub.routePath);
  const out = path.join(DIST, output);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, pageShell({ headHtml, mainHtml }), 'utf8');

  registerPage({
    routePath: hub.routePath,
    output,
    title: hub.title,
    description,
    canonical,
    robots: DEFAULT_ROBOTS,
    ogImagePath: SEO.defaultOgImage,
    sourceFiles: publicItems.map((it) => it.sourceFile),
    lastmod: getLastmod(ROOT, publicItems.map((it) => it.sourceFile), null),
    type: `hub-${type}`
  });
  return true;
}

function buildContentPage(item, hubAvailable) {
  const type = item.type;
  const hub = hubInfo(type);
  const canonical = item.canonical;
  const routePath = item.routePath;
  const pageUrl = canonical;
  const crumbs = [
    homeCrumb,
    ...(hub && hubAvailable ? [{ name: hub.label, path: hub.routePath, url: absUrl(hub.routePath) }] : []),
    { name: item.displayTitle, path: routePath, url: canonical }
  ];
  const articleImageUrl = absUrl(item.ogImage);
  let mainEntity = null;
  if (type === 'article') mainEntity = articleNode(item, pageUrl, { imageUrl: articleImageUrl });
  else if (type === 'project') mainEntity = creativeWorkNode(item, pageUrl, { imageUrl: articleImageUrl });

  const graph = buildPageGraph({
    pageUrl,
    title: item.title,
    description: item.description,
    ogImagePath: item.ogImage,
    webPageType: 'WebPage',
    breadcrumbs: crumbs,
    mainEntity
  });

  const extraMeta = [];
  if (type === 'article') {
    if (item.datePublished) extraMeta.push(`<meta property="article:published_time" content="${esc(item.datePublished)}">`);
    if (item.dateModified) extraMeta.push(`<meta property="article:modified_time" content="${esc(item.dateModified)}">`);
  }

  const leadHtml = item.lead
    ? `\n                <p class="legal__lead" data-bidi>${esc(item.lead)}</p>`
    : '';
  const dateHtml = item.datePublished
    ? `\n                <p class="legal__updated"><time datetime="${esc(item.datePublished)}">${esc(item.datePublished)}</time></p>`
    : '';

  const related = [];
  if (hub && hubAvailable) related.push({ href: hub.routePath, label: `كل ${hub.label}` });
  const siblings = contentItemsForType(type).filter((it) => it.routePath !== routePath).slice(0, 3);
  for (const sib of siblings) related.push({ href: sib.routePath, label: sib.displayTitle });
  const relatedHtml = related.length
    ? `                <section class="legal__section">
                    <h2 class="legal__heading">روابط ذات صلة</h2>
                    <ul class="related-links">
${related.map((r) => `                        <li><a href="${esc(r.href)}">${esc(r.label)}</a></li>`).join('\n')}
                    </ul>
                </section>`
    : '';

  const mainHtml = `    <main id="main">
        <section class="legal" id="content-page">
            ${breadcrumbsMarkup(crumbs)}
            <header class="legal__head">
                ${item.kicker ? `<p class="section-kicker">${esc(item.kicker)}</p>\n                ` : ''}<h1 class="legal__title">${esc(item.displayTitle)}</h1>${leadHtml}${dateHtml}
            </header>
            <div class="legal__body">
${renderContentSections(item.sections)}
${relatedHtml ? `\n${relatedHtml}\n` : ''}            </div>
        </section>
${ctaMarkup()}
    </main>`;

  const headHtml = renderHead({
    title: item.title,
    description: item.description,
    canonicalPath: routePath,
    canonical,
    ogImagePath: item.ogImage,
    ogImageType: inferImageType(item.ogImage),
    ogWidth: item.ogImageWidth,
    ogHeight: item.ogImageHeight,
    ogAlt: item.ogAlt,
    ogType: type === 'article' ? 'article' : 'website',
    robots: item.robots,
    extraMeta,
    jsonLdData: graph
  });

  const output = routeOutput(routePath);
  const out = path.join(DIST, output);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, pageShell({ headHtml, mainHtml }), 'utf8');

  registerPage({
    routePath,
    output,
    title: item.title,
    description: item.description,
    canonical,
    robots: item.robots,
    ogImagePath: item.ogImage,
    sourceFiles: [item.sourceFile],
    lastmod: getLastmod(ROOT, [item.sourceFile], item.dateModified || item.datePublished || null),
    type: `content-${type}`
  });
}

/* ---------- Auto-discovered hand-written HTML pages ---------- */
const HTML_EXCLUDE_DIRS = new Set([
  'dist', 'node_modules', '.git', 'assets', 'tools', 'tests', 'test', 'content',
  'work', 'services', 'privacy', 'articles', 'projects',
  'admin', 'private', 'drafts', 'draft', 'preview', 'internal', 'tmp', 'staging'
]);

function discoverHandWrittenPages() {
  const found = [];
  const managedRoutes = new Set(STATIC_PAGES.map((p) => normalizePath(p.path)));

  const visit = (dir, relDir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (HTML_EXCLUDE_DIRS.has(entry.name)) continue;
        visit(full, relDir ? `${relDir}/${entry.name}` : entry.name);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
        if (/^google[0-9a-f]+\.html$/i.test(entry.name)) continue;
        if (!relDir && (entry.name === 'index.html' || entry.name === '404.html')) continue;
        if (entry.name !== 'index.html' && relDir) continue; // only directory index pages get clean URLs
        const routePath = relDir ? `/${relDir}/` : `/${entry.name}`;
        if (managedRoutes.has(normalizePath(routePath))) continue;
        if (isPrivatePath(routePath)) continue;
        found.push({ file: full, rel: path.relative(ROOT, full).replace(/\\/g, '/'), routePath });
      }
    }
  };
  visit(ROOT, '');
  return found.sort((a, b) => a.routePath.localeCompare(b.routePath));
}

function buildDiscoveredPage(found) {
  const htmlRaw = fs.readFileSync(found.file, 'utf8');
  const routePath = normalizePath(found.routePath);
  const parsed = parsePageMeta(htmlRaw, { path: routePath });

  if (!parsed.title) {
    throw new Error(`${found.rel}: could not derive a title. Add <title> or an <h1> to this page.`);
  }
  if (!parsed.description) {
    throw new Error(`${found.rel}: could not derive a meta description. Add <meta name="description"> or an opening paragraph.`);
  }

  let ogImagePath = parsed.ogImagePath || SEO.defaultOgImage;
  if (!/^https?:\/\//i.test(ogImagePath)) {
    const candidate = '/' + String(ogImagePath).replace(/^\/+/, '');
    if (!fs.existsSync(path.join(ROOT, candidate.slice(1)))) ogImagePath = SEO.defaultOgImage;
    else ogImagePath = candidate;
  }
  const robots = parsed.robots || DEFAULT_ROBOTS;
  const canonical = parsed.rawCanonicalHref
    ? absUrl(normalizePath(parsed.canonicalPath))
    : absUrl(routePath);
  const title = parsed.title;
  const description = parsed.description;
  const crumbs = routePath === '/'
    ? null
    : [homeCrumb, { name: title.split('|')[0].trim(), path: routePath, url: canonical }];

  const graph = buildPageGraph({
    pageUrl: canonical,
    title,
    description,
    ogImagePath,
    webPageType: 'WebPage',
    breadcrumbs: crumbs
  });
  const meta = {
    title,
    description,
    canonicalPath: parsed.canonicalPath,
    canonical,
    ogImagePath,
    ogWidth: OG.width,
    ogHeight: OG.height,
    ogAlt: parsed.ogAlt || title,
    ogType: parsed.ogType || 'website',
    robots,
    language: parsed.language,
    direction: parsed.direction
  };

  let html = htmlRaw;
  const oldOriginMatch = /<link\s+rel="canonical"\s+href="(https?:\/\/[^/"]+)/i.exec(html);
  const previous = oldOriginMatch ? oldOriginMatch[1] : 'https://raqeem-website.pages.dev';
  if (previous !== SITE_URL) html = html.split(previous).join(SITE_URL);

  if (hasSeoBlock(html, 'meta')) {
    html = replaceSeoBlock(html, 'meta', (indent) => renderMetaTags({ ...meta, indent }));
    if (hasSeoBlock(html, 'jsonld')) html = replaceSeoBlock(html, 'jsonld', (indent) => renderJsonLd(graph, indent));
    else html = html.replace(/<\/head>/i, () => `\n${renderJsonLd(graph)}\n</head>`);
  } else {
    html = normalizeStaticHtml(html, meta, graph);
  }
  if (hasSeoBlock(html, 'footer-services')) {
    html = replaceSeoBlock(html, 'footer-services', (indent) => serviceListMarkup(ALL_SERVICES, indent));
  }
  html = html.replace(/[ \t]*<!--\s*google-site-verification\s*-->\s*/g, '');

  const output = routeOutput(routePath);
  const out = path.join(DIST, output);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html, 'utf8');

  registerPage({
    routePath,
    output,
    title,
    description,
    canonical,
    robots,
    ogImagePath,
    sourceFiles: [found.rel],
    lastmod: getLastmod(ROOT, [found.rel], null),
    type: 'html'
  });
}

/* ---------- 404 page ---------- */
function build404() {
  const graph = { '@context': 'https://schema.org', '@graph': [organizationNode()] };
  const headHtml = renderHead({
    title: 'الصفحة غير موجودة | رقيم',
    description: 'الصفحة التي تبحث عنها غير موجودة على موقع رقيم. يمكنك العودة إلى الرئيسية أو استعراض أعمالنا وخدماتنا.',
    canonicalPath: null,
    omitCanonical: true,
    ogImagePath: SEO.defaultOgImage,
    ogAlt: 'رقيم | التصميم والتسويق الرقمي',
    robots: SEO.noindexRobots,
    jsonLdData: graph
  });
  const mainHtml = `    <main id="main">
        <section class="legal" id="not-found">
            <header class="legal__head">
                <p class="section-kicker">خطأ 404</p>
                <h1 class="legal__title">لم نعثر على هذه الصفحة.</h1>
                <p class="legal__lead">قد يكون الرابط قديمًا أو غير صحيح. يمكنك العودة إلى الرئيسية أو استعراض أعمالنا وخدماتنا.</p>
            </header>
            <div class="legal__body">
                <div class="archive-actions">
                    <a class="btn" href="/">العودة إلى الرئيسية</a>
                    <a class="link-arrow" href="/#work"><span>أعمالنا</span><span class="link-arrow__line" aria-hidden="true"></span></a>
                    <a class="link-arrow" href="/#services"><span>خدماتنا</span><span class="link-arrow__line" aria-hidden="true"></span></a>
                </div>
            </div>
        </section>
    </main>`;
  fs.writeFileSync(path.join(DIST, '404.html'), pageShell({ headHtml, mainHtml }), 'utf8');
}

/* ---------- Sitemap / robots / manifest / analytics config ---------- */
function validateRegistry() {
  const byPath = new Map();
  const titles = new Map();
  const descriptions = new Map();
  const canonicals = new Map();
  for (const page of REGISTRY) {
    if (byPath.has(page.routePath)) {
      throw new Error(`Duplicate route "${page.routePath}" from ${byPath.get(page.routePath)} and ${page.type}`);
    }
    byPath.set(page.routePath, page.type);
    if (!page.title || !String(page.title).trim()) throw new Error(`Missing SEO title for ${page.routePath}`);
    if (!page.description || !String(page.description).trim()) throw new Error(`Missing SEO description for ${page.routePath}`);
    if (/noindex/i.test(page.robots) && page.indexable) {
      throw new Error(`Page ${page.routePath} has noindex robots but is marked indexable`);
    }
    if (isPrivatePath(page.routePath) && page.indexable) {
      throw new Error(`Private path ${page.routePath} must not be indexable`);
    }
    if (page.indexable) {
      if (!/^https:\/\//i.test(page.canonical)) throw new Error(`Canonical for ${page.routePath} must be absolute HTTPS`);
      if (titles.has(page.title)) throw new Error(`Duplicate title on ${page.routePath} and ${titles.get(page.title)}`);
      titles.set(page.title, page.routePath);
      if (descriptions.has(page.description)) throw new Error(`Duplicate description on ${page.routePath} and ${descriptions.get(page.description)}`);
      descriptions.set(page.description, page.routePath);
      if (canonicals.has(page.canonical)) throw new Error(`Duplicate canonical ${page.canonical} on ${page.routePath} and ${canonicals.get(page.canonical)}`);
      canonicals.set(page.canonical, page.routePath);
    }
  }
}

function buildSitemap() {
  const entries = REGISTRY
    .filter((page) => page.indexable)
    .map((page) => ({ loc: page.canonical, lastmod: page.lastmod || '' }));
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), buildSitemapXml(entries), 'utf8');
  fs.writeFileSync(path.join(DIST, 'sitemap.txt'), buildSitemapTxt(entries), 'utf8');
  return entries.length;
}

function buildRobots() {
  fs.writeFileSync(path.join(DIST, 'robots.txt'), buildRobotsTxt(), 'utf8');
}

function buildManifest() {
  const manifest = {
    name: BRAND.name,
    short_name: BRAND.shortName,
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    display: 'standalone',
    background_color: '#F2EFE8',
    theme_color: '#0F5132',
    icons: [
      { src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  };
  fs.writeFileSync(path.join(DIST, 'site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

function buildAnalyticsConfig() {
  const out = `/* Generated by tools/build.mjs from GA_MEASUREMENT_ID. Do not edit by hand. */\nwindow.RAQEEM_ANALYTICS_ID = ${JSON.stringify(GA_VALID)};\n`;
  const outFile = path.join(DIST, 'assets/js/analytics-config.js');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, out, 'utf8');
}

function verifyBuiltSecurityTags() {
  const htmlFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile() && entry.name.endsWith('.html') && !/^google[0-9a-f]+\.html$/i.test(entry.name)) htmlFiles.push(p);
    }
  };
  walk(DIST);
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const rel = path.relative(DIST, file).replace(/\\/g, '/');
    const verification = (html.match(/<meta\s+name="google-site-verification"/gi) || []).length;
    if (verification !== 1) throw new Error(`${rel}: expected exactly one google-site-verification meta tag, found ${verification}`);
    const titles = (html.match(/<title\b/gi) || []).length;
    if (titles !== 1) throw new Error(`${rel}: expected exactly one <title>, found ${titles}`);
    const desc = (html.match(/<meta\s+name="description"/gi) || []).length;
    if (desc !== 1) throw new Error(`${rel}: expected exactly one meta description, found ${desc}`);
    const canonical = (html.match(/<link\s+rel="canonical"/gi) || []).length;
    if (rel !== '404.html' && canonical !== 1) throw new Error(`${rel}: expected exactly one canonical link, found ${canonical}`);
    if (rel === '404.html' && canonical !== 0) throw new Error(`${rel}: 404 page must not have a canonical link`);
  }
}

function prepareDist() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
}

function copyStaticFiles() {
  const assetsSrc = path.join(ROOT, 'assets');
  if (fs.existsSync(assetsSrc)) {
    fs.cpSync(assetsSrc, path.join(DIST, 'assets'), { recursive: true });
  }
  for (const file of ['_headers', '_redirects']) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DIST, file));
  }
  // Preserve Google Search Console HTML-file verification tokens if placed at root.
  for (const name of fs.readdirSync(ROOT)) {
    if (/^google[0-9a-f]+\.html$/i.test(name)) fs.copyFileSync(path.join(ROOT, name), path.join(DIST, name));
  }
}

/* ---------- Assemble site data before writing pages ---------- */
const workList = workEntries(CATEGORIES, WORK_ORDER).map((entry) => {
  const candidate = entry.ogImage;
  const exists = fs.existsSync(path.join(ROOT, candidate.replace(/^\/+/, '')));
  return {
    ...entry,
    ogImagePath: exists ? candidate : SEO.defaultOgImage
  };
});

const existingServices = SERVICES.map((s) => ({
  ...s,
  ogImage: getServiceImagePath(s, ROOT),
  sourceFiles: ['tools/site-data.mjs']
}));

const contentServices = CONTENT_ITEMS.filter((item) => item.type === 'service');
for (const item of contentServices) {
  if (SERVICES.some((s) => s.slug === item.slug)) {
    throw new Error(`${item.sourceFile}: service slug "${item.slug}" already exists in tools/site-data.mjs`);
  }
}
const allContentServices = contentServices.map(contentServiceToService);
ALL_SERVICES = [
  ...existingServices,
  ...allContentServices.filter((s) => !/noindex/i.test(s.robots || ''))
];

/* ---------- Execute ---------- */
prepareDist();
copyStaticFiles();

const homePage = STATIC_PAGES.find((p) => p.path === '/');
const otherStaticPages = STATIC_PAGES.filter((p) => p.path !== '/');
if (homePage) processStaticPage(homePage);

const serviceCount = existingServices.length + allContentServices.length;
const allServicesForBuild = [...existingServices, ...allContentServices];
allServicesForBuild.forEach((service, i) => buildServicePage(service, i));

workList.forEach((entry, i) => buildWorkPage(entry, i, workList));

for (const page of otherStaticPages) processStaticPage(page);

const discovered = discoverHandWrittenPages();
for (const found of discovered) buildDiscoveredPage(found);

const contentNonService = CONTENT_ITEMS.filter((item) => item.type !== 'service');
const hubs = {
  article: buildContentHub('article', contentNonService),
  project: buildContentHub('project', contentNonService)
};
let contentPageCount = 0;
for (const item of contentNonService) {
  const hub = hubInfo(item.type);
  const hubAvailable = Boolean(hub && hubs[item.type]);
  buildContentPage(item, hubAvailable);
  contentPageCount++;
}

build404();
validateRegistry();
const sitemapCount = buildSitemap();
buildRobots();
buildManifest();
buildAnalyticsConfig();
verifyBuiltSecurityTags();

const staticCount = STATIC_PAGES.filter((p) => fs.existsSync(path.join(ROOT, p.source))).length;
console.log(`Built ${workList.length} work pages, ${serviceCount} service pages, ${staticCount} static pages, ${contentPageCount} content pages, ${Object.values(hubs).filter(Boolean).length} content hubs, 404.html, sitemap.xml + sitemap.txt (${sitemapCount} URLs), robots.txt, site.webmanifest, and static assets into dist/.`);
console.log(`Analytics: ${GA_VALID ? 'enabled for ' + GA_VALID : 'disabled (set GA_MEASUREMENT_ID to enable)'}`);
console.log(`Google site verification meta: included (${process.env.GOOGLE_SITE_VERIFICATION ? 'env override' : 'default token'}).`);
