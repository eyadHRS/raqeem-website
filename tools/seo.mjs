/* ==========================================================================
   Central SEO engine for the Raqeem static site.
   Every page (hand-written HTML, service, portfolio, future content) gets its
   metadata, canonical URL, Open Graph/Twitter tags, JSON-LD, sitemap entry and
   robots directives from this module + tools/site-data.mjs.

   Zero runtime dependencies; used by tools/build.mjs and tests.
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  SITE_URL,
  BRAND,
  OG,
  SEO,
  PRIVATE_PATH_PREFIXES,
  WORK_META,
  SERVICES
} from './site-data.mjs';

export const SITE_ORIGIN = SITE_URL;
export const DEFAULT_ROBOTS = SEO.indexRobots;

export const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function absUrl(p) {
  const value = String(p == null ? '' : p);
  if (/^https?:\/\//i.test(value)) return value;
  return SITE_URL + (value.startsWith('/') ? value : '/' + value);
}

export function normalizePath(p) {
  let value = '/' + String(p || '').replace(/^\/+/, '');
  if (!value.endsWith('/') && !/\.[a-z0-9]+$/i.test(value)) value += '/';
  return value;
}

export function truncateText(input, max = 158) {
  const text = String(input || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  if (space > max * 0.55) cut = cut.slice(0, space);
  return cut.replace(/[\s،,.؛;:—-]+$/u, '') + '…';
}

export function stripTags(html) {
  return decodeEntities(String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function inferImageType(imagePath) {
  const ext = path.extname(String(imagePath || '').split(/[?#]/)[0]).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return OG.type;
}

export function normalizeRobots(robots, fallback = DEFAULT_ROBOTS) {
  return String(robots || fallback).replace(/\s+/g, ' ').trim();
}

export function isPrivatePath(routePath) {
  const p = normalizePath(routePath).toLowerCase();
  return PRIVATE_PATH_PREFIXES.some((prefix) => p.startsWith(prefix))
    || /^\/(?:admin|private|drafts?|preview|internal|test|tests|tmp|staging)(?:\/|$)/.test(p);
}

export function resolveCanonical(input, routePath) {
  const fallback = absUrl(normalizePath(routePath));
  if (!input) return fallback;
  const raw = String(input).trim();
  if (!raw) return fallback;
  if (/^https?:\/\//i.test(raw)) {
    const u = new URL(raw);
    const other = new URL(SITE_URL);
    if (u.origin !== other.origin) {
      throw new Error(`Canonical URL "${raw}" is outside the configured production origin ${SITE_URL}`);
    }
    return raw;
  }
  return absUrl(normalizePath(raw));
}

export function isIndexable({ robots, canonical, routePath }) {
  const r = String(robots || '');
  if (/noindex/i.test(r)) return false;
  if (isPrivatePath(routePath)) return false;
  return canonical === absUrl(normalizePath(routePath));
}

/* ---------- JSON-LD nodes ---------- */

export function organizationNode() {
  return {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: BRAND.name,
    alternateName: BRAND.alternateNames,
    url: `${SITE_URL}/`,
    logo: { '@type': 'ImageObject', url: BRAND.logoUrl },
    description: BRAND.orgDescription,
    email: BRAND.email,
    telephone: BRAND.telephone,
    sameAs: BRAND.socials.map((s) => s.url),
    areaServed: BRAND.areaServed.map((code) => ({ '@type': 'Country', name: code }))
  };
}

export function websiteNode() {
  return {
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: `${SITE_URL}/`,
    name: BRAND.name,
    alternateName: BRAND.shortName,
    inLanguage: SEO.language,
    publisher: { '@id': `${SITE_URL}/#organization` }
  };
}

export function webPageNode({
  pageUrl,
  title,
  description,
  ogImagePath,
  type = 'WebPage',
  mainEntityId = null,
  inLanguage = SEO.language
}) {
  const imageUrl = absUrl(ogImagePath || SEO.defaultOgImage);
  return {
    '@type': type,
    '@id': `${pageUrl}#webpage`,
    url: pageUrl,
    name: title,
    description,
    inLanguage,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    about: { '@id': `${SITE_URL}/#organization` },
    primaryImageOfPage: {
      '@type': 'ImageObject',
      url: imageUrl,
      width: OG.width,
      height: OG.height
    },
    ...(mainEntityId ? { mainEntity: { '@id': mainEntityId } } : {})
  };
}

export function breadcrumbNode(items) {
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

export function serviceNode(service, pageUrl, ogImagePath) {
  return {
    '@type': 'Service',
    '@id': `${pageUrl}#service`,
    name: service.name,
    serviceType: service.name,
    description: service.description,
    url: pageUrl,
    image: absUrl(ogImagePath),
    provider: { '@id': `${SITE_URL}/#organization` },
    areaServed: BRAND.areaServed.map((code) => ({ '@type': 'Country', name: code }))
  };
}

export function articleNode(item, pageUrl, { imageUrl = null } = {}) {
  return {
    '@type': 'Article',
    '@id': `${pageUrl}#article`,
    headline: item.displayTitle || item.title,
    description: item.description,
    ...(imageUrl ? { image: imageUrl } : {}),
    author: { '@id': `${SITE_URL}/#organization` },
    publisher: { '@id': `${SITE_URL}/#organization` },
    mainEntityOfPage: { '@id': `${pageUrl}#webpage` },
    inLanguage: item.language || SEO.language,
    ...(item.datePublished ? { datePublished: item.datePublished } : {}),
    ...(item.dateModified ? { dateModified: item.dateModified } : {})
  };
}

export function creativeWorkNode(item, pageUrl, { imageUrl = null } = {}) {
  return {
    '@type': 'CreativeWork',
    '@id': `${pageUrl}#creativework`,
    name: item.displayTitle || item.title,
    description: item.description,
    url: pageUrl,
    creator: { '@id': `${SITE_URL}/#organization` },
    inLanguage: item.language || SEO.language,
    ...(imageUrl ? { image: imageUrl } : {}),
    ...(item.datePublished ? { datePublished: item.datePublished } : {}),
    ...(item.dateModified ? { dateModified: item.dateModified } : {})
  };
}

/* Build a complete @graph for a page. All @id references resolve inside the graph. */
export function buildPageGraph({
  pageUrl,
  title,
  description,
  ogImagePath,
  webPageType = 'WebPage',
  breadcrumbs = null,
  mainEntity = null,
  extraNodes = []
}) {
  const graph = [
    organizationNode(),
    websiteNode(),
    webPageNode({
      pageUrl,
      title,
      description,
      ogImagePath,
      type: webPageType,
      mainEntityId: mainEntity ? mainEntity['@id'] : null
    })
  ];
  if (mainEntity) graph.push(mainEntity);
  if (breadcrumbs && breadcrumbs.length) graph.push(breadcrumbNode(breadcrumbs));
  for (const node of extraNodes) if (node) graph.push(node);
  return { '@context': 'https://schema.org', '@graph': graph };
}

/* ---------- Meta / head rendering ---------- */

export function renderMetaTags({
  title,
  description,
  canonicalPath = null,
  canonical = null,
  omitCanonical = false,
  ogImagePath = SEO.defaultOgImage,
  ogImageType = null,
  ogWidth = OG.width,
  ogHeight = OG.height,
  ogAlt = null,
  ogType = 'website',
  robots = DEFAULT_ROBOTS,
  extraMeta = [],
  indent = '    '
}) {
  if (!title) throw new Error('SEO: page title is required');
  if (!description) throw new Error(`SEO: description is required for "${title}"`);
  const canonicalUrl = omitCanonical ? '' : (canonical || (canonicalPath ? absUrl(canonicalPath) : ''));
  const imageUrl = absUrl(ogImagePath || SEO.defaultOgImage);
  const imageType = ogImageType || inferImageType(ogImagePath || SEO.defaultOgImage);
  const alt = ogAlt || title;
  const lines = [];

  lines.push(`<title>${esc(title)}</title>`);
  lines.push(`<meta name="description" content="${esc(description)}">`);
  lines.push(`<meta name="author" content="${esc(BRAND.name)}">`);
  lines.push(`<meta name="robots" content="${esc(normalizeRobots(robots))}">`);
  lines.push(`<meta name="theme-color" content="${esc(SEO.themeColor)}">`);
  if (canonicalUrl) lines.push(`<link rel="canonical" href="${esc(canonicalUrl)}">`);
  if (SEO.verification) {
    lines.push(`<meta name="google-site-verification" content="${esc(SEO.verification)}">`);
  }

  lines.push('');
  lines.push('<!-- ===== Open Graph ===== -->');
  lines.push(`<meta property="og:type" content="${esc(ogType)}">`);
  lines.push(`<meta property="og:site_name" content="${esc(BRAND.name)}">`);
  lines.push(`<meta property="og:title" content="${esc(title)}">`);
  lines.push(`<meta property="og:description" content="${esc(description)}">`);
  if (canonicalUrl) lines.push(`<meta property="og:url" content="${esc(canonicalUrl)}">`);
  lines.push(`<meta property="og:image" content="${esc(imageUrl)}">`);
  lines.push(`<meta property="og:image:type" content="${esc(imageType)}">`);
  lines.push(`<meta property="og:image:width" content="${esc(ogWidth)}">`);
  lines.push(`<meta property="og:image:height" content="${esc(ogHeight)}">`);
  lines.push(`<meta property="og:image:alt" content="${esc(alt)}">`);
  lines.push(`<meta property="og:locale" content="${esc(SEO.locale)}">`);
  for (const tag of extraMeta || []) lines.push(tag);

  lines.push('');
  lines.push('<!-- ===== Twitter Card ===== -->');
  lines.push(`<meta name="twitter:card" content="${esc(SEO.twitterCard)}">`);
  lines.push(`<meta name="twitter:title" content="${esc(title)}">`);
  lines.push(`<meta name="twitter:description" content="${esc(description)}">`);
  lines.push(`<meta name="twitter:image" content="${esc(imageUrl)}">`);
  lines.push(`<meta name="twitter:image:alt" content="${esc(alt)}">`);

  return lines.map((line) => (line ? indent + line : '')).join('\n');
}

export function renderJsonLd(data, indent = '    ') {
  const json = JSON.stringify(data, null, 2)
    .replace(/</g, '\\u003c')
    .split('\n')
    .map((line) => indent + line)
    .join('\n');
  return `${indent}<script type="application/ld+json">\n${json}\n${indent}</script>`;
}

/* Full <head> content for data-generated pages. Static source pages keep their
   page-specific preloads (e.g. hero image) and only regenerate managed blocks. */
export function renderHead(opts) {
  const metaBlock = renderMetaTags({ ...opts, indent: '    ' });
  const extraHead = opts.extraHead || '';
  const ld = opts.jsonLdData ? `\n${renderJsonLd(opts.jsonLdData, '    ')}` : '';
  return `    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="referrer" content="strict-origin-when-cross-origin">
    <meta name="color-scheme" content="light">

    <!-- ===== Primary Meta ===== -->
${metaBlock}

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

/* ---------- Static / hand-written HTML handling ---------- */

function parseAttrs(tag) {
  const attrs = {};
  const re = /([A-Za-z0-9:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] !== undefined ? m[2] : m[3]);
  return attrs;
}

export function parsePageMeta(html, fallback = {}) {
  let metaDescription = '';
  let robotsAttr = '';
  let canonicalHref = '';
  let ogImage = '';
  let ogImageAlt = '';
  let ogType = '';
  let ogTitle = '';
  let ogDescription = '';
  let twitterTitle = '';
  let twitterDescription = '';
  let twitterImage = '';
  let verification = '';

  let m;
  const metaRe = /<meta\b[^>]*>/gi;
  while ((m = metaRe.exec(html))) {
    const a = parseAttrs(m[0]);
    const name = (a.name || '').toLowerCase();
    const prop = (a.property || '').toLowerCase();
    if (name === 'description') metaDescription = a.content || '';
    else if (name === 'robots') robotsAttr = a.content || '';
    else if (name === 'google-site-verification') verification = a.content || '';
    else if (name === 'twitter:title') twitterTitle = a.content || '';
    else if (name === 'twitter:description') twitterDescription = a.content || '';
    else if (name === 'twitter:image') twitterImage = a.content || '';
    else if (prop === 'og:image') ogImage = a.content || '';
    else if (prop === 'og:image:alt') ogImageAlt = a.content || '';
    else if (prop === 'og:type') ogType = a.content || '';
    else if (prop === 'og:title') ogTitle = a.content || '';
    else if (prop === 'og:description') ogDescription = a.content || '';
  }
  const linkRe = /<link\b[^>]*>/gi;
  while ((m = linkRe.exec(html))) {
    const a = parseAttrs(m[0]);
    if ((a.rel || '').toLowerCase() === 'canonical') canonicalHref = a.href || '';
  }

  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Tag = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const bodyHtml = html.replace(/<head[\s\S]*?<\/head>/i, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ');
  const firstP = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(bodyHtml);
  const htmlTag = /<html\b([^>]*)>/i.exec(html);
  const htmlAttrs = htmlTag ? parseAttrs(htmlTag[1]) : {};

  const h1 = h1Tag ? stripTags(h1Tag[1]) : '';
  const rawTitle = titleTag ? stripTags(titleTag[1]) : '';
  const title = rawTitle || h1 || fallback.title || '';
  const paragraph = firstP ? stripTags(firstP[1]) : '';
  const rawDescription = metaDescription || paragraph || fallback.description || '';
  const description = truncateText(rawDescription, 158);

  let canonicalPath = fallback.path || '/';
  if (canonicalHref) {
    try {
      const u = new URL(canonicalHref, SITE_URL + '/');
      canonicalPath = u.pathname || canonicalPath;
    } catch { /* keep fallback path */ }
  }

  let ogImagePath = ogImage || fallback.ogImage || SEO.defaultOgImage;
  if (/^https?:\/\//i.test(ogImagePath)) {
    try {
      const u = new URL(ogImagePath);
      const site = new URL(SITE_URL);
      ogImagePath = u.origin === site.origin ? u.pathname : SEO.defaultOgImage;
    } catch { ogImagePath = SEO.defaultOgImage; }
  }

  return {
    title,
    description,
    canonicalPath,
    rawCanonicalHref: canonicalHref,
    robots: normalizeRobots(robotsAttr || fallback.robots || DEFAULT_ROBOTS),
    ogImagePath,
    ogAlt: ogImageAlt || ogTitle || title,
    ogType: ogType || fallback.ogType || 'website',
    ogTitle: ogTitle || title,
    ogDescription: ogDescription || description,
    twitterTitle: twitterTitle || title,
    twitterDescription: twitterDescription || description,
    twitterImage: twitterImage || absUrl(ogImagePath),
    verification,
    language: htmlAttrs.lang || SEO.language,
    direction: htmlAttrs.dir || SEO.direction,
    h1
  };
}

/* Replace a marked block in a hand-written HTML page:
   <!-- seo:name:start --> ... <!-- seo:name:end --> */
export function replaceSeoBlock(html, name, content) {
  const re = new RegExp(`([ \\t]*)<!--\\s*seo:${name}:start\\s*-->[\\s\\S]*?([ \\t]*)<!--\\s*seo:${name}:end\\s*-->`);
  if (!re.test(html)) return html;
  return html.replace(re, (_, indent, endIndent) => {
    const body = typeof content === 'function' ? content(indent) : String(content);
    return `${indent}<!-- seo:${name}:start -->\n${body}\n${endIndent}<!-- seo:${name}:end -->`;
  });
}

export function hasSeoBlock(html, name) {
  return new RegExp(`<!--\\s*seo:${name}:start\\s*-->`).test(html);
}

/* Normalize metadata, verification, canonical, Open Graph, Twitter and JSON-LD
   of a hand-written HTML page that has no managed markers. */
export function normalizeStaticHtml(html, meta, graph) {
  let out = String(html);
  if (!/<head\b[^>]*>/i.test(out)) throw new Error('HTML page is missing a <head> element');
  if (!/<html\b[^>]*\blang\s*=/i.test(out)) {
    out = out.replace(/<html\b/i, `<html lang="${esc(meta.language || SEO.language)}"`);
  }
  if (!/<html\b[^>]*\bdir\s*=/i.test(out)) {
    out = out.replace(/<html\b/i, `<html dir="${esc(meta.direction || SEO.direction)}"`);
  }
  if (!/<meta\b[^>]*charset\s*=/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (m) => `${m}\n    <meta charset="UTF-8">`);
  }

  out = out
    .replace(/[ \t]*<title\b[^>]*>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/[ \t]*<link\b[^>]*\brel\s*=\s*["']canonical["'][^>]*>\s*/gi, '')
    .replace(/[ \t]*<meta\b[^>]*\bname\s*=\s*["'](?:description|robots|author|theme-color|google-site-verification|twitter:[^"']+)["'][^>]*>\s*/gi, '')
    .replace(/[ \t]*<meta\b[^>]*\bproperty\s*=\s*["']og:[^"']+["'][^>]*>\s*/gi, '')
    .replace(/[ \t]*<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  const block = `\n${renderMetaTags(meta)}\n${renderJsonLd(graph)}\n`;
  out = out.replace(/<\/head>/i, `${block}</head>`);
  return out;
}

/* ---------- Sitemap / robots / lastmod ---------- */

const shallowCache = new Map();
function isShallowRepo(root) {
  if (shallowCache.has(root)) return shallowCache.get(root);
  let shallow = true;
  try {
    const out = execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    shallow = out === 'true';
  } catch {
    shallow = true;
  }
  shallowCache.set(root, shallow);
  return shallow;
}

export function getLastmod(root, sourceFiles = [], explicit = null) {
  if (explicit) {
    const value = String(explicit).trim();
    if (/^\d{4}-\d{2}-\d{2}(?:[T ][\d:.+-]+Z?)?$/.test(value) && !Number.isNaN(Date.parse(value))) return value;
  }
  // Shallow CI clones cannot provide reliable per-file history, so omit git-based lastmod.
  if (isShallowRepo(root)) return '';
  const files = (sourceFiles || []).filter((rel) => rel && fs.existsSync(path.join(root, rel)));
  if (!files.length) return '';
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cI', '--', ...files], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    return /^\d{4}-\d{2}-\d{2}T/.test(out) ? out : '';
  } catch {
    return '';
  }
}

function xmlEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export function buildSitemapXml(entries) {
  const seen = new Set();
  const rows = [];
  for (const entry of entries) {
    const loc = entry && entry.loc ? String(entry.loc) : '';
    if (!loc) continue;
    if (!/^https:\/\//i.test(loc)) throw new Error(`Sitemap URL must be absolute HTTPS: ${loc}`);
    if (seen.has(loc)) continue;
    seen.add(loc);
    const lastmod = entry.lastmod || '';
    rows.push(`  <url>
    <loc>${xmlEsc(loc)}</loc>${lastmod ? `\n    <lastmod>${xmlEsc(lastmod)}</lastmod>` : ''}
  </url>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows.join('\n')}
</urlset>
`;
}

export function buildSitemapTxt(entries) {
  const seen = new Set();
  const lines = [];
  for (const entry of entries) {
    const loc = entry && entry.loc ? String(entry.loc) : '';
    if (!loc) continue;
    if (!/^https:\/\//i.test(loc)) throw new Error(`Sitemap URL must be absolute HTTPS: ${loc}`);
    if (seen.has(loc)) continue;
    seen.add(loc);
    lines.push(loc);
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

export function buildRobotsTxt() {
  const disallow = PRIVATE_PATH_PREFIXES.map((p) => `Disallow: ${p}`).join('\n');
  return `User-agent: *
Allow: /
${disallow}

Sitemap: ${SITE_URL}/sitemap.xml
Sitemap: ${SITE_URL}/sitemap.txt
`;
}

/* ---------- Shared route knowledge ---------- */

export function workEntries(categories = [], order = []) {
  const byId = Object.fromEntries(categories.map((c) => [c.id, c]));
  const ids = [];
  for (const id of order) if (byId[id] && !ids.includes(id)) ids.push(id);
  for (const c of categories) if (!ids.includes(c.id)) ids.push(c.id);
  return ids.map((id) => {
    const cat = byId[id];
    const existing = WORK_META[id];
    const meta = existing || deriveWorkMeta(cat);
    return { id, cat, meta, ogImage: `/assets/og/work-${id}.jpg` };
  });
}

export function deriveWorkMeta(cat) {
  const intro = cat.intro || cat.description || `أعمال رقيم في مجال ${cat.title}.`;
  const title = `${cat.title} | رقيم`;
  return {
    title,
    description: truncateText(intro, 158),
    ogAlt: `رقيم | أعمال ${cat.title}`,
    intro,
    imageAlt: `نماذج من أعمال رقيم في ${cat.title}`
  };
}

export function getServiceImagePath(service, root = process.cwd()) {
  if (service.ogImage) return service.ogImage;
  const candidate = `/assets/og/service-${service.slug}.jpg`;
  if (fs.existsSync(path.join(root, candidate.slice(1)))) return candidate;
  return SEO.defaultOgImage;
}

export function serviceListMarkup(services, indent = '                    ') {
  return services.map((s) => `${indent}<li><a href="/services/${esc(s.slug)}/">${esc(s.name)}</a></li>`).join('\n');
}

export { SERVICES };
