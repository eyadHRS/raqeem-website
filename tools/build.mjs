/* ==========================================================================
   Raqeem static site builder.
   Zero runtime dependencies. Run with: node tools/build.mjs

   Outputs a clean production site into dist/ (source files are never modified):
     dist/index.html
     dist/privacy/index.html
     dist/services/<slug>/index.html
     dist/work/<category>/index.html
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
     GOOGLE_SITE_VERIFICATION     Google Search Console HTML meta token
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  SITE_URL,
  BRAND,
  OG,
  WORK_META,
  WORK_ORDER,
  SERVICES,
  PRIVACY_META,
  getRouteList
} from './site-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const GA_ID = (process.env.GA_MEASUREMENT_ID || '').trim();
const GA_VALID = /^G-[A-Z0-9]{4,20}$/i.test(GA_ID) ? GA_ID : '';
if (GA_ID && !GA_VALID) console.warn('Ignoring invalid GA_MEASUREMENT_ID:', GA_ID);
const VERIFICATION = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();

/* ---------- Load existing portfolio data + optimized manifest ---------- */
const sandbox = { window: {} };
for (const file of ['assets/js/portfolio-data.js', 'assets/js/portfolio-opt.js']) {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  vm.runInNewContext(code, sandbox, { filename: file });
}
const CATEGORIES = (sandbox.window.RAQEEM_PORTFOLIO && sandbox.window.RAQEEM_PORTFOLIO.categories) || [];
const OPT = (sandbox.window.RAQEEM_OPT && sandbox.window.RAQEEM_OPT.images) || {};
const BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/* ---------- Helpers ---------- */
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const urlPath = (p) => '/' + String(p).split('/').map(encodeURIComponent).join('/');
const abs = (p) => SITE_URL + (p.startsWith('/') ? p : '/' + p);

function jsonLd(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
}

function orgNode() {
  return {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: BRAND.name,
    alternateName: BRAND.shortName,
    url: `${SITE_URL}/`,
    logo: { '@type': 'ImageObject', url: BRAND.logoUrl },
    description: 'وكالة تسويق رقمي متخصصة في الهوية البصرية، التصميم الجرافيكي، تصميم السوشيال ميديا، مونتاج الفيديو واستراتيجيات التسويق.',
    email: BRAND.email,
    telephone: BRAND.telephone,
    sameAs: BRAND.socials.map((s) => s.url),
    areaServed: [
      { '@type': 'Country', name: 'SA' },
      { '@type': 'Country', name: 'AE' }
    ]
  };
}

function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: `${SITE_URL}/`,
    name: BRAND.name,
    inLanguage: 'ar',
    publisher: { '@id': `${SITE_URL}/#organization` }
  };
}

function breadcrumbNode(items) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${items[items.length - 1].url}#breadcrumb`,
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url
    }))
  };
}

function verificationMeta() {
  return VERIFICATION
    ? `    <meta name="google-site-verification" content="${esc(VERIFICATION)}">`
    : '';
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

function head({ title, description, canonicalPath, ogImagePath, ogAlt, ogType = 'website', robots, jsonLdData, extraHead = '' }) {
  const canonical = abs(canonicalPath);
  const ogImage = abs(ogImagePath);
  const ld = jsonLdData ? `\n    <script type="application/ld+json">\n${jsonLd(jsonLdData)}\n    </script>` : '';
  return `    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="referrer" content="strict-origin-when-cross-origin">
    <meta name="color-scheme" content="light">

    <!-- ===== Primary Meta ===== -->
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="author" content="${esc(BRAND.name)}">
    <meta name="robots" content="${esc(robots || 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1')}">
    <meta name="theme-color" content="#0F5132">
    <link rel="canonical" href="${esc(canonical)}">
${verificationMeta()}

    <!-- ===== Open Graph ===== -->
    <meta property="og:type" content="${esc(ogType)}">
    <meta property="og:site_name" content="${esc(BRAND.name)}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${esc(canonical)}">
    <meta property="og:image" content="${esc(ogImage)}">
    <meta property="og:image:type" content="${OG.type}">
    <meta property="og:image:width" content="${OG.width}">
    <meta property="og:image:height" content="${OG.height}">
    <meta property="og:image:alt" content="${esc(ogAlt)}">
    <meta property="og:locale" content="ar_SA">

    <!-- ===== Twitter Card ===== -->
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(title)}">
    <meta name="twitter:description" content="${esc(description)}">
    <meta name="twitter:image" content="${esc(ogImage)}">
    <meta name="twitter:image:alt" content="${esc(ogAlt)}">

    <!-- ===== Icons ===== -->
    <link rel="icon" type="image/png" href="/assets/icons/Icon.png" sizes="500x500">
    <link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png" sizes="180x180">
    <link rel="manifest" href="/site.webmanifest">

    <!-- ===== Fonts Preload (woff2) ===== -->
    <link rel="preload" href="/assets/font/thmanya/desplay/woff2/thmanyahserifdisplay-Black.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="preload" href="/assets/font/thmanya/text/woff2/thmanyahseriftext-Regular.woff2" as="font" type="font/woff2" crossorigin>

    <!-- ===== Stylesheet ===== -->
    <link rel="stylesheet" href="/assets/css/style.css">
    <noscript>
        <style>
            .reveal, .line__i, .reveal-img { opacity: 1 !important; transform: none !important; clip-path: none !important; }
            .no-js-hide { display: none !important; }
        </style>
    </noscript>${extraHead}${ld}`;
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

function footerMarkup() {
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
                    <li><a href="/services/social-media-content/">تصميم السوشيال ميديا</a></li>
                    <li><a href="/services/print-design/">تصميم المطبوعات</a></li>
                    <li><a href="/services/advertising-design/">التصاميم الإعلانية والحملات</a></li>
                    <li><a href="/services/visual-identity/">الهوية البصرية</a></li>
                    <li><a href="/services/video-editing/">المونتاج</a></li>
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
    if (it.url) parts.push(`<a href="${esc(it.path)}">${esc(it.name)}</a>`);
    else parts.push(`<span aria-current="page">${esc(it.name)}</span>`);
  });
  return `<nav class="breadcrumbs" aria-label="مسار التنقل">${parts.join('')}</nav>`;
}

function pageShell({ headHtml, mainHtml }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
${headHtml}
</head>

<body>
${headerMarkup()}

${mainHtml}

${footerMarkup()}
</body>
</html>
`;
}

/* ---------- Category pages ---------- */
function buildWorkPage(cat, orderIndex) {
  const meta = WORK_META[cat.id];
  if (!meta) return;
  const canonicalPath = `/work/${cat.id}/`;
  const ogImagePath = `/assets/og/work-${cat.id}.jpg`;
  const crumbs = [
    { name: 'الرئيسية', path: '/', url: abs('/') },
    { name: 'أعمالنا', path: '/#work', url: abs('/') + '#work' },
    { name: cat.title, path: canonicalPath, url: abs(canonicalPath) }
  ];
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode(),
      websiteNode(),
      {
        '@type': 'CollectionPage',
        '@id': `${abs(canonicalPath)}#webpage`,
        url: abs(canonicalPath),
        name: meta.title,
        description: meta.description,
        inLanguage: 'ar',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        about: { '@id': `${SITE_URL}/#organization` },
        primaryImageOfPage: { '@type': 'ImageObject', url: abs(ogImagePath), width: OG.width, height: OG.height }
      },
      breadcrumbNode(crumbs)
    ]
  };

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
            </div>
        </section>
${ctaMarkup()}
    </main>`;

  const headHtml = head({
    title: meta.title,
    description: meta.description,
    canonicalPath,
    ogImagePath,
    ogAlt: meta.ogAlt,
    jsonLdData: ld
  });

  const dir = path.join(DIST, 'work', cat.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pageShell({ headHtml, mainHtml }), 'utf8');
}

/* ---------- Service pages ---------- */
function buildServicePage(service, index) {
  const canonicalPath = `/services/${service.slug}/`;
  const ogImagePath = `/assets/og/service-${service.slug}.jpg`;
  const pageUrl = abs(canonicalPath);
  const crumbs = [
    { name: 'الرئيسية', path: '/', url: abs('/') },
    { name: 'خدماتنا', path: '/#services', url: abs('/') + '#services' },
    { name: service.name, path: canonicalPath, url: pageUrl }
  ];
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      orgNode(),
      websiteNode(),
      {
        '@type': 'Service',
        '@id': `${pageUrl}#service`,
        name: service.name,
        serviceType: service.name,
        description: service.description,
        url: pageUrl,
        image: abs(ogImagePath),
        provider: { '@id': `${SITE_URL}/#organization` },
        areaServed: [
          { '@type': 'Country', name: 'SA' },
          { '@type': 'Country', name: 'AE' }
        ]
      },
      {
        '@type': 'WebPage',
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: service.title,
        description: service.description,
        inLanguage: 'ar',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        mainEntity: { '@id': `${pageUrl}#service` }
      },
      breadcrumbNode(crumbs)
    ]
  };

  const sectionsHtml = service.sections.map((sec) => {
    const paragraphs = (sec.paragraphs || []).map((p) => `                    <p data-bidi>${esc(p)}</p>`).join('\n');
    const list = sec.list && sec.list.length
      ? `\n                    <ul>\n${sec.list.map((li) => `                        <li data-bidi>${esc(li)}</li>`).join('\n')}\n                    </ul>`
      : '';
    return `                <section class="legal__section">
                    <h2 class="legal__heading">${esc(sec.heading)}</h2>
${paragraphs}${list}
                </section>`;
  }).join('\n');

  const relatedWorks = (service.relatedWorks || [])
    .filter((id) => WORK_META[id] && BY_ID[id])
    .map((id) => {
      const desc = WORK_META[id].ogAlt.replace(/^رقيم\s*\|\s*/, '');
      return `                        <li><a href="/work/${id}/">${esc(BY_ID[id].title)} — ${esc(desc)}</a></li>`;
    })
    .join('\n');

  const otherServices = SERVICES
    .filter((s) => s.slug !== service.slug)
    .map((s) => `                        <li><a href="/services/${s.slug}/">${esc(s.name)}</a></li>`)
    .join('\n');

  const mainHtml = `    <main id="main">
        <section class="legal" id="service">
            ${breadcrumbsMarkup(crumbs)}
            <header class="legal__head">
                <p class="section-kicker">خدماتنا — ${String(index + 1).padStart(2, '0')}</p>
                <h1 class="legal__title">${esc(service.name)}</h1>
                <p class="legal__lead" data-bidi>${esc(service.lead)}</p>
            </header>
            <div class="legal__body">
${sectionsHtml}
                <section class="legal__section">
                    <h2 class="legal__heading">أعمال ذات صلة</h2>
                    <ul class="related-links">
${relatedWorks}
                    </ul>
                </section>
                <section class="legal__section">
                    <h2 class="legal__heading">خدمات أخرى</h2>
                    <ul class="related-links">
${otherServices}
                    </ul>
                </section>
            </div>
        </section>
${ctaMarkup()}
    </main>`;

  const headHtml = head({
    title: service.title,
    description: service.description,
    canonicalPath,
    ogImagePath,
    ogAlt: service.ogAlt,
    jsonLdData: ld
  });

  const dir = path.join(DIST, 'services', service.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pageShell({ headHtml, mainHtml }), 'utf8');
}

/* ---------- 404 page ---------- */
function build404() {
  const ld = { '@context': 'https://schema.org', '@graph': [orgNode()] };
  const headHtml = head({
    title: 'الصفحة غير موجودة | رقيم',
    description: 'الصفحة التي تبحث عنها غير موجودة على موقع رقيم. يمكنك العودة إلى الرئيسية أو استعراض أعمالنا وخدماتنا.',
    canonicalPath: '/404.html',
    ogImagePath: '/assets/og/home.jpg',
    ogAlt: 'رقيم | التصميم والتسويق الرقمي',
    robots: 'noindex, follow',
    jsonLdData: ld
  }).replace(/    <link rel="canonical"[^\n]*\n/, '');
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
function buildSitemap() {
  const routes = getRouteList(CATEGORIES);
  const body = routes.map((r) => `  <url>
    <loc>${esc(abs(r.url))}</loc>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`).join('\n');
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`, 'utf8');
}

function buildRobots() {
  fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`, 'utf8');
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

/* Transform hand-written HTML in memory and write only to dist. Source files
   at the repository root are never modified by the build. */
function transformHtml(sourceRel, targetRel) {
  const src = path.join(ROOT, sourceRel);
  if (!fs.existsSync(src)) return;
  let html = fs.readFileSync(src, 'utf8');

  // Keep home and privacy on the same site origin as generated pages.
  const canonical = /<link\s+rel="canonical"\s+href="(https?:\/\/[^/"]+)/i.exec(html);
  const previous = canonical ? canonical[1] : 'https://raqeem-website.pages.dev';
  if (previous !== SITE_URL) html = html.split(previous).join(SITE_URL);

  // Optional Search Console verification meta tag injection.
  const marker = '    <!-- google-site-verification -->';
  const managedRe = /[ \t]*<meta name="google-site-verification" content="[^"]*">\n?(?=[ \t]*<!-- google-site-verification -->)/g;
  if (!html.includes(marker)) {
    if (VERIFICATION) {
      const tag = `    <meta name="google-site-verification" content="${esc(VERIFICATION)}">\n${marker}`;
      html = html.replace('</head>', `${tag}\n</head>`);
    }
  } else if (VERIFICATION) {
    html = html.replace(managedRe, '');
    const tag = `    <meta name="google-site-verification" content="${esc(VERIFICATION)}">\n${marker}`;
    html = html.replace(marker, tag);
  } else {
    html = html.replace(managedRe, '');
  }

  const out = path.join(DIST, targetRel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html, 'utf8');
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
  transformHtml('index.html', 'index.html');
  transformHtml('privacy/index.html', 'privacy/index.html');
}

/* ---------- Execute ---------- */
prepareDist();
copyStaticFiles();
let scanned = 0;
for (const id of WORK_ORDER) {
  const cat = BY_ID[id];
  if (!cat) continue;
  buildWorkPage(cat, scanned);
  scanned++;
}
SERVICES.forEach((service, i) => buildServicePage(service, i));
build404();
buildSitemap();
buildRobots();
buildManifest();
buildAnalyticsConfig();

console.log(`Built ${WORK_ORDER.filter((id) => BY_ID[id]).length} work pages, ${SERVICES.length} service pages, 404.html, sitemap.xml, robots.txt, site.webmanifest, and static assets into dist/.`);
console.log(`Analytics: ${GA_VALID ? 'enabled for ' + GA_VALID : 'disabled (set GA_MEASUREMENT_ID to enable)'}`);
if (VERIFICATION) console.log('Google site verification meta injected.');
