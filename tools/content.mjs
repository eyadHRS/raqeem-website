/* ==========================================================================
   Optional content collection discovery for the Raqeem static builder.

   Drop JSON files anywhere under content/ (recursively). The production build
   automatically turns each file into a public page, derives SEO metadata from
   its own content, adds it to sitemap.xml, JSON-LD and internal links, and
   excludes drafts/private items from indexing.

   Supported types:
     service  -> /services/<slug>/
     article  -> /articles/<slug>/
     project  -> /projects/<slug>/
     landing  -> /<slug>/            (marketing campaign / offer page)
     page     -> custom `path`

   Minimal item:
     {
       "type": "article",
       "slug": "design-trends-2026",
       "title": "...",
       "description": "...",
       "body": ["...", "..."],
       "publishedAt": "2026-01-15"
     }

   Optional overrides: seo.title, seo.description, seo.canonical, seo.robots,
   seo.image, seo.imageAlt, path, draft, private, sections, relatedWorks.
   ========================================================================== */

import fs from 'node:fs';
import path from 'node:path';
import {
  SITE_URL,
  SEO,
  OG
} from './site-data.mjs';
import {
  DEFAULT_ROBOTS,
  truncateText,
  stripTags,
  normalizePath,
  resolveCanonical,
  isPrivatePath
} from './seo.mjs';

const CONTENT_TYPES = {
  service: { prefix: '/services/', kicker: 'خدماتنا' },
  article: { prefix: '/articles/', kicker: 'مقالات' },
  project: { prefix: '/projects/', kicker: 'مشاريع' },
  landing: { prefix: '/', kicker: '' },
  page: { prefix: '/', kicker: '' }
};

export const RESERVED_CONTENT_PATHS = [
  '/', '/404.html', '/privacy/', '/work/', '/services/', '/articles/', '/projects/',
  '/assets/', '/admin/', '/private/', '/drafts/', '/draft/', '/preview/', '/internal/',
  '/test/', '/tests/', '/tmp/', '/staging/'
];

function walkJson(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJson(p, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) out.push(p);
  }
  return out.sort();
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PATH_RE = /^\/[a-z0-9](?:[a-z0-9-]*)(?:\/[a-z0-9](?:[a-z0-9-]*))*\/$/;

function normalizeDate(value) {
  if (!value) return '';
  const s = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ][\d:.+-]+Z?)?$/.test(s)) return '';
  return Number.isNaN(Date.parse(s)) ? '' : s;
}

function textFromBody(item) {
  const parts = [];
  const push = (v) => { if (typeof v === 'string') parts.push(stripTags(v)); };
  if (typeof item.body === 'string') push(item.body);
  if (typeof item.content === 'string') push(item.content);
  if (Array.isArray(item.body)) item.body.forEach(push);
  if (Array.isArray(item.sections)) {
    for (const sec of item.sections) {
      if (!sec) continue;
      if (Array.isArray(sec.paragraphs)) sec.paragraphs.forEach(push);
      else push(sec.paragraphs);
      if (Array.isArray(sec.list)) sec.list.forEach(push);
    }
  }
  if (Array.isArray(item.list)) item.list.forEach(push);
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

function normalizeSections(item, fallbackText) {
  if (Array.isArray(item.sections) && item.sections.length) {
    return item.sections.map((sec) => ({
      heading: sec && sec.heading ? String(sec.heading).trim() : '',
      paragraphs: sec && Array.isArray(sec.paragraphs)
        ? sec.paragraphs.map((p) => String(p).trim()).filter(Boolean)
        : (sec && sec.paragraphs ? [String(sec.paragraphs).trim()] : []),
      list: sec && Array.isArray(sec.list) ? sec.list.map((l) => String(l).trim()).filter(Boolean) : []
    })).filter((sec) => sec.heading || sec.paragraphs.length || sec.list.length);
  }
  const paragraphs = [];
  if (typeof item.body === 'string') paragraphs.push(...item.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean));
  else if (Array.isArray(item.body)) paragraphs.push(...item.body.map((p) => String(p).trim()).filter(Boolean));
  else if (typeof item.content === 'string') paragraphs.push(...item.content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean));
  const list = Array.isArray(item.list) ? item.list.map((l) => String(l).trim()).filter(Boolean) : [];
  if (!paragraphs.length && fallbackText) paragraphs.push(fallbackText);
  return [{ heading: '', paragraphs, list }];
}

function resolveContentImage(root, rawImage, warnings, label) {
  if (!rawImage) return null;
  let value = String(rawImage).trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) {
    try {
      const u = new URL(value);
      const site = new URL(SITE_URL);
      // External image hosts cannot be checked locally; keep them as provided.
      if (u.origin !== site.origin) return { path: value, external: true, exists: true };
      value = u.pathname;
    } catch {
      return null;
    }
  }
  value = '/' + value.replace(/^\/+/, '');
  const file = path.join(root, value.replace(/^\/+/, '').split(/[?#]/)[0]);
  if (!fs.existsSync(file)) {
    warnings.push(`${label}: social image ${value} was not found; using the default site image instead.`);
    return null;
  }
  return { path: value, external: false, exists: true };
}

function isReservedContentPath(routePath, type, explicitPath) {
  if (['/', '/404.html', '/index.html', '/privacy/', '/work/', '/services/', '/articles/', '/projects/', '/assets/'].includes(routePath)) return true;
  if (routePath.startsWith('/assets/') || routePath.startsWith('/admin/') || routePath.startsWith('/private/')) return true;
  if (explicitPath) {
    const allowedOwnPrefix = (type === 'service' && routePath.startsWith('/services/'))
      || (type === 'article' && routePath.startsWith('/articles/'))
      || (type === 'project' && routePath.startsWith('/projects/'));
    const touchesExistingArea = ['/work/', '/privacy/'].some((p) => routePath.startsWith(p))
      || (['/services/', '/articles/', '/projects/'].some((p) => routePath.startsWith(p)) && !allowedOwnPrefix);
    if (touchesExistingArea) return true;
  }
  return false;
}

export function discoverContent(root) {
  const contentDir = path.join(root, 'content');
  const warnings = [];
  const items = [];

  for (const file of walkJson(contentDir)) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    let item;
    try {
      item = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`${rel}: invalid JSON (${err.message})`);
    }
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`${rel}: content item must be a JSON object`);
    }

    const type = String(item.type || '').trim().toLowerCase();
    const def = CONTENT_TYPES[type];
    if (!def) {
      throw new Error(`${rel}: unknown content type "${item.type || ''}" (expected service, article, project, landing or page)`);
    }

    const slug = String(item.slug || path.basename(file, '.json')).trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new Error(`${rel}: invalid slug "${item.slug || ''}" (use lowercase letters, digits and hyphens)`);
    }

    let routePath;
    const explicitPath = Boolean(item.path);
    if (item.path) {
      routePath = normalizePath(String(item.path));
    } else if (type === 'page') {
      throw new Error(`${rel}: type "page" requires an explicit "path" (for example "/about/")`);
    } else {
      routePath = `${def.prefix}${slug}/`.replace(/\/+/g, '/');
    }
    if (!PATH_RE.test(routePath)) {
      throw new Error(`${rel}: invalid path "${routePath}" (must be lowercase, start and end with "/", e.g. "/ramadan-offer/")`);
    }
    if (isReservedContentPath(routePath, type, explicitPath)) {
      throw new Error(`${rel}: path "${routePath}" is reserved by the site (use a different slug/path)`);
    }
    if (isPrivatePath(routePath)) {
      warnings.push(`${rel}: skipped private path "${routePath}".`);
      continue;
    }

    const isPrivate = item.private === true || item.visibility === 'private';
    if (isPrivate) {
      warnings.push(`${rel}: skipped private item.`);
      continue;
    }
    const isDraft = item.draft === true || item.published === false || item.published === 'false';
    const seo = (item.seo && typeof item.seo === 'object') ? item.seo : {};

    const displayTitle = String(
      seo.title || item.title || item.name || item.headline || item.heading || ''
    ).trim();
    if (!displayTitle) {
      throw new Error(`${rel}: missing "title" (or "name"/"headline")`);
    }
    let title = displayTitle;
    if (!seo.title && !/رقيم|Raqeem/i.test(displayTitle)) title = `${displayTitle} | رقيم`;

    const bodyText = textFromBody(item);
    let description = String(
      seo.description || item.description || item.excerpt || item.summary || item.lead || bodyText || ''
    ).replace(/\s+/g, ' ').trim();
    if (!description) {
      throw new Error(`${rel}: missing "description" and no body text to derive one from`);
    }
    if (!seo.description && !item.description && !item.excerpt && description.length < 40 && bodyText) {
      description = truncateText(`${displayTitle} — ${description}`, 158);
    } else {
      description = truncateText(description, 158);
    }

    const imageInfo = resolveContentImage(
      root,
      seo.image || item.image || item.ogImage || item.cover || null,
      warnings,
      rel
    );
    const ogImage = imageInfo ? imageInfo.path : SEO.defaultOgImage;
    const hasCustomImage = Boolean(imageInfo && imageInfo.path && imageInfo.path !== SEO.defaultOgImage);
    const ogAlt = String(seo.imageAlt || item.imageAlt || item.image_alt || displayTitle);
    const ogImageWidth = Number(seo.imageWidth || item.imageWidth) || OG.width;
    const ogImageHeight = Number(seo.imageHeight || item.imageHeight) || OG.height;

    const canonicalPath = normalizePath(routePath);
    const canonical = resolveCanonical(seo.canonical || item.canonical || null, canonicalPath);

    let robots = String(seo.robots || item.robots || DEFAULT_ROBOTS).replace(/\s+/g, ' ').trim();
    if (isDraft) robots = SEO.nofollowRobots;

    const datePublished = normalizeDate(item.publishedAt || item.datePublished || item.publishDate || item.date);
    const dateModified = normalizeDate(item.updatedAt || item.dateModified || item.updated || item.modifiedAt);

    const lead = String(item.lead || item.excerpt || '').trim();
    const kicker = String(seo.kicker || item.kicker || def.kicker || '').trim();
    const name = String(item.name || item.serviceName || displayTitle).trim();

    const normalized = {
      type,
      slug,
      sourceFile: rel,
      routePath,
      canonicalPath,
      canonical,
      title,
      displayTitle,
      name,
      description,
      lead,
      kicker,
      sections: normalizeSections(item, bodyText),
      relatedWorks: Array.isArray(item.relatedWorks) ? item.relatedWorks.map(String) : [],
      ogImage,
      ogAlt,
      ogImageWidth,
      ogImageHeight,
      hasCustomImage,
      robots,
      isDraft,
      datePublished,
      dateModified,
      language: String(item.language || SEO.language),
      noindex: /noindex/i.test(robots)
    };

    items.push(normalized);
  }

  return { items, warnings };
}
