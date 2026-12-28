import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseMeta, parseJsonLd, collectUrls, startServer } from './helpers.mjs';
import {
  DEFAULT_GOOGLE_SITE_VERIFICATION,
  GOOGLE_SITE_VERIFICATION,
  SEO
} from '../tools/site-data.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');

function walk(dir, filter, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, filter, out);
    else if (filter(p)) out.push(p);
  }
  return out.sort();
}

test('Google Search Console verification meta tag is present exactly once with the exact token in every built HTML page', () => {
  assert.equal(DEFAULT_GOOGLE_SITE_VERIFICATION, 'C3pV8if1it5KzyFinuqG50T2gYOEA0jRk71_yGywzP8');
  assert.equal(GOOGLE_SITE_VERIFICATION, DEFAULT_GOOGLE_SITE_VERIFICATION);
  assert.equal(SEO.verification, DEFAULT_GOOGLE_SITE_VERIFICATION);

  for (const sourceRel of ['index.html', 'privacy/index.html']) {
    const source = fs.readFileSync(path.join(ROOT, sourceRel), 'utf8');
    const tags = source.match(/<meta\s+name="google-site-verification"[^>]*>/gi) || [];
    assert.equal(tags.length, 1, `${sourceRel} has one verification tag in source`);
    assert.match(tags[0], /content="C3pV8if1it5KzyFinuqG50T2gYOEA0jRk71_yGywzP8"/);
  }

  const htmlFiles = walk(DIST, (p) => p.endsWith('.html'));
  assert.ok(htmlFiles.length >= 15, 'all public HTML pages inspected');
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const meta = parseMeta(html);
    assert.equal(meta.metaCount('name', 'google-site-verification'), 1, `${path.relative(DIST, file)} verification count`);
    assert.equal(meta.name('google-site-verification'), DEFAULT_GOOGLE_SITE_VERIFICATION, `${path.relative(DIST, file)} token`);
    const head = html.slice(0, html.indexOf('</head>'));
    assert.equal((head.match(/google-site-verification/g) || []).length, 1, `${path.relative(DIST, file)} tag is inside <head>`);
  }
});

test('centralized metadata, canonicals, OG/Twitter and JSON-LD are consistent across all public pages', () => {
  const pages = walk(DIST, (p) => p.endsWith('.html') && !p.endsWith('404.html'));
  assert.ok(pages.length >= 14);
  const titles = new Set();
  const descriptions = new Set();
  const canonicals = new Set();
  for (const file of pages) {
    const html = fs.readFileSync(file, 'utf8');
    const meta = parseMeta(html);
    assert.ok(meta.title && meta.title.length > 10, `${file} title`);
    assert.ok(meta.name('description') && meta.name('description').length >= 50, `${file} description`);
    assert.ok(meta.canonical && meta.canonical.startsWith('https://'), `${file} absolute HTTPS canonical`);
    assert.equal(meta.prop('og:url'), meta.canonical, `${file} og:url matches canonical`);
    assert.equal(meta.prop('og:site_name'), 'رقيم | Raqeem');
    assert.equal(meta.prop('og:locale'), 'ar_SA');
    assert.equal(meta.name('twitter:card'), 'summary_large_image');
    const rel = path.relative(DIST, file).replace(/\\/g, '/');
    const expectedSuffix = rel === 'index.html' ? '/' : '/' + rel.replace(/index\.html$/, '');
    assert.ok(meta.canonical.endsWith(expectedSuffix), `${rel} canonical points to itself (${meta.canonical})`);
    assert.ok(!titles.has(meta.title), `duplicate title ${meta.title}`);
    assert.ok(!descriptions.has(meta.name('description')), 'duplicate description');
    assert.ok(!canonicals.has(meta.canonical), 'duplicate canonical');
    titles.add(meta.title);
    descriptions.add(meta.name('description'));
    canonicals.add(meta.canonical);

    const { blocks, nodes } = parseJsonLd(html);
    assert.ok(blocks.length >= 1, `${rel} JSON-LD present`);
    for (const block of blocks) assert.equal(block['@context'], 'https://schema.org');
    const org = nodes.find((n) => n['@type'] === 'Organization');
    assert.ok(org, `${rel} Organization`);
    assert.deepEqual(org.alternateName, [
      'رقيم', 'Raqeem', 'Raqeem Agency', 'Raqeem Marketing Agency',
      'شركة رقيم للتسويق الرقمي', 'وكالة رقيم للتسويق'
    ]);
    assert.ok(org.sameAs.length === 4);
    assert.ok(nodes.some((n) => n['@type'] === 'WebSite'), `${rel} WebSite`);
    if (rel === 'index.html') {
      assert.ok(nodes.some((n) => n['@type'] === 'WebPage' && n['@id'].endsWith('/#webpage')), 'home has WebPage node');
    }
    const raw = JSON.stringify(blocks);
    const definedIds = new Set(nodes.map((n) => n['@id']).filter(Boolean));
    for (const m of raw.matchAll(/"@id"\s*:\s*"([^"]+)"/g)) {
      assert.ok(definedIds.has(m[1]), `${rel} unresolved @id ${m[1]}`);
    }
  }
});

test('sitemap.xml follows modern sitemap rules and robots.txt protects only private paths', async () => {
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.doesNotMatch(sitemap, /<(changefreq|priority)>/, 'Google ignores changefreq/priority; not emitted');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(locs).size, locs.length, 'no duplicate URLs');
  assert.equal(locs.length, 14, 'all 14 current public pages listed');
  for (const loc of locs) {
    assert.match(loc, /^https:\/\/raqeem-website\.pages\.dev\//);
    assert.doesNotMatch(loc, /404|privacy\?|draft|private|admin|test/i);
  }
  const lastmods = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  assert.ok(lastmods.length > 0, 'reliable git-based lastmod values included');
  for (const value of lastmods) {
    assert.match(value, /^\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?$/);
    assert.ok(!Number.isNaN(Date.parse(value)), `lastmod "${value}" is a valid date`);
  }

  const sitemapTxt = fs.readFileSync(path.join(DIST, 'sitemap.txt'), 'utf8');
  const txtLocs = sitemapTxt.trim().split(/\r?\n/);
  assert.deepEqual(txtLocs, locs, 'sitemap.txt mirrors sitemap.xml URLs');
  assert.match(sitemapTxt, /\n$/);

  const robots = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
  assert.match(robots, /^User-agent: \*/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/raqeem-website\.pages\.dev\/sitemap\.xml$/m);
  assert.match(robots, /^Sitemap: https:\/\/raqeem-website\.pages\.dev\/sitemap\.txt$/m);
  for (const privatePrefix of ['/admin/', '/private/', '/drafts/', '/preview/', '/test/']) {
    assert.ok(robots.includes(`Disallow: ${privatePrefix}`), `robots disallows ${privatePrefix}`);
  }
  for (const publicPath of ['/assets/', '/services/', '/work/', '/articles/', '/projects/', '.css', '.js', '.webp']) {
    assert.ok(!robots.includes(`Disallow: ${publicPath}`), `robots does not block ${publicPath}`);
  }
  assert.equal((robots.match(/^User-agent:/gm) || []).length, 1);
});

test('future content, drafts, private items and hand-written pages are handled automatically by the build', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raqeem-future-seo-'));
  try {
    fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'privacy'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'content', 'articles'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'content', 'services'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'content', 'landing'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'content', 'misc'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'about'), { recursive: true });

    for (const f of ['build.mjs', 'site-data.mjs', 'seo.mjs', 'content.mjs']) {
      fs.copyFileSync(path.join(ROOT, 'tools', f), path.join(tmp, 'tools', f));
    }
    for (const f of ['portfolio-data.js', 'portfolio-opt.js']) {
      fs.copyFileSync(path.join(ROOT, 'assets', 'js', f), path.join(tmp, 'assets', 'js', f));
    }
    for (const f of ['index.html', '_headers', '_redirects']) {
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    fs.copyFileSync(path.join(ROOT, 'privacy', 'index.html'), path.join(tmp, 'privacy', 'index.html'));

    const longParagraph = 'نقدّم في رقيم خدمات التصميم والتسويق الرقمي للعلامات التجارية في السعودية والإمارات، ونبني الهوية والمحتوى الذي يجعل العلامة تُرى وتُتذكّر بوضوح واحترافية.';
    const aboutParagraph = 'رقيم وكالة إبداعية تجمع بين التصميم والاستراتيجية، وتساعد العلامات التجارية في السعودية والإمارات على بناء حضور بصري واضح ومتّسق.';
    const writeContent = (rel, obj) => {
      fs.mkdirSync(path.dirname(path.join(tmp, 'content', rel)), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'content', rel), JSON.stringify(obj, null, 2));
    };

    writeContent('articles/design-guide.json', {
      type: 'article',
      slug: 'design-guide',
      title: 'دليل الهوية البصرية للعلامات الجديدة',
      description: 'دليل عملي يشرح كيف تبني العلامة الجديدة هويتها البصرية ومحتواها بوضوح واتساق.',
      publishedAt: '2026-01-10',
      updatedAt: '2026-02-20',
      body: [longParagraph, 'نبدأ من فهم العلامة والجمهور ثم نبني الاتجاه البصري المناسب.']
    });
    writeContent('services/packaging-design.json', {
      type: 'service',
      slug: 'packaging-design',
      title: 'تصميم التغليف',
      description: 'تصميم تغليف للعلامات التجارية يجمع بين وضوح الرسالة واتساق الهوية البصرية.',
      lead: 'تغليف يحمل هوية العلامة بوضوح.',
      sections: [{ heading: 'ما يتضمنه العمل', paragraphs: ['نصمم التغليف بما يتوافق مع هوية العلامة ومتطلبات الإنتاج.'] }],
      relatedWorks: ['law']
    });
    writeContent('landing/ramadan-offer.json', {
      type: 'landing',
      slug: 'ramadan-offer',
      title: 'عرض رمضان للتسويق الرقمي',
      body: [longParagraph]
    });
    writeContent('misc/draft-article.json', {
      type: 'article',
      slug: 'draft-article',
      title: 'مسودة مقال غير منشورة',
      description: 'وصف لمسودة مقال يجب ألا تظهر في خرائط الموقع أو الفهارس.',
      draft: true,
      body: [longParagraph]
    });
    writeContent('misc/private-item.json', {
      type: 'article',
      slug: 'private-item',
      title: 'محتوى خاص',
      description: 'وصف لمحتوى خاص يجب ألا يُبنى في الموقع نهائيًا.',
      private: true,
      body: [longParagraph]
    });
    writeContent('misc/hidden-offer.json', {
      type: 'landing',
      slug: 'hidden-offer',
      title: 'عرض غير مفهرس',
      description: 'وصف لعرض مؤقت غير مفهرس في محركات البحث.',
      robots: 'noindex, follow',
      body: [longParagraph]
    });

    fs.writeFileSync(path.join(tmp, 'about', 'index.html'), `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>من نحن | رقيم</title>
</head>
<body>
    <main>
        <h1>من نحن</h1>
        <p>${aboutParagraph}</p>
    </main>
</body>
</html>
`);

    const buildOutput = execFileSync(process.execPath, [path.join(tmp, 'tools', 'build.mjs')], {
      cwd: tmp,
      env: { ...process.env, SITE_URL: '', GOOGLE_SITE_VERIFICATION: '' },
      encoding: 'utf8',
      stdio: 'pipe'
    });
    assert.match(buildOutput, /Built 6 work pages, 7 service pages, 2 static pages, 4 content pages, 1 content hubs/, 'new service, pages and article hub built automatically');

    const dist = path.join(tmp, 'dist');
    const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8');
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.equal(new Set(locs).size, locs.length, 'future sitemap has no duplicate URLs');
    assert.ok(locs.every((l) => l.startsWith('https://raqeem-website.pages.dev/')), 'future sitemap uses production HTTPS origin');
    for (const expected of [
      '/services/packaging-design/', '/articles/design-guide/', '/articles/', '/ramadan-offer/', '/about/'
    ]) {
      assert.ok(locs.includes('https://raqeem-website.pages.dev' + expected), `sitemap includes ${expected}`);
    }
    for (const forbidden of ['draft-article', 'private-item', 'hidden-offer', '404']) {
      assert.ok(!locs.some((l) => l.includes(forbidden)), `sitemap excludes ${forbidden}`);
    }
    assert.match(sitemap, /<loc>https:\/\/raqeem-website\.pages\.dev\/articles\/design-guide\/<\/loc>\s*<lastmod>2026-02-20<\/lastmod>/);

    // Article: derived brand suffix in title, Article JSON-LD, article OG type, hub link.
    const articleHtml = fs.readFileSync(path.join(dist, 'articles', 'design-guide', 'index.html'), 'utf8');
    const articleMeta = parseMeta(articleHtml);
    assert.equal(articleMeta.title, 'دليل الهوية البصرية للعلامات الجديدة | رقيم');
    assert.equal(articleMeta.canonical, 'https://raqeem-website.pages.dev/articles/design-guide/');
    assert.equal(articleMeta.prop('og:type'), 'article');
    assert.equal(articleMeta.prop('article:published_time'), '2026-01-10');
    assert.equal(articleMeta.name('google-site-verification'), DEFAULT_GOOGLE_SITE_VERIFICATION);
    assert.ok(articleHtml.includes('href="/articles/"'), 'article links to auto-generated hub');
    const articleLd = parseJsonLd(articleHtml);
    const articleNode = articleLd.nodes.find((n) => n['@type'] === 'Article');
    assert.ok(articleNode, 'Article node generated');
    assert.equal(articleNode.headline, 'دليل الهوية البصرية للعلامات الجديدة');
    assert.equal(articleNode.datePublished, '2026-01-10');
    assert.equal(articleNode.dateModified, '2026-02-20');
    assert.equal(articleNode.author['@id'], 'https://raqeem-website.pages.dev/#organization');

    // Auto-generated hub lists published article only.
    const hubHtml = fs.readFileSync(path.join(dist, 'articles', 'index.html'), 'utf8');
    assert.ok(hubHtml.includes('href="/articles/design-guide/"'));
    assert.ok(!hubHtml.includes('draft-article'));
    assert.ok(parseJsonLd(hubHtml).nodes.some((n) => n['@type'] === 'CollectionPage'));
    assert.equal(parseMeta(hubHtml).name('google-site-verification'), DEFAULT_GOOGLE_SITE_VERIFICATION);

    // New content service is auto-built, auto-linked from footers and other service pages.
    const serviceHtml = fs.readFileSync(path.join(dist, 'services', 'packaging-design', 'index.html'), 'utf8');
    const serviceMeta = parseMeta(serviceHtml);
    assert.equal(serviceMeta.title, 'تصميم التغليف | رقيم');
    assert.equal(serviceMeta.name('description'), 'تصميم تغليف للعلامات التجارية يجمع بين وضوح الرسالة واتساق الهوية البصرية.');
    assert.ok(parseJsonLd(serviceHtml).nodes.some((n) => n['@type'] === 'Service'));
    const homeHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
    assert.ok(homeHtml.includes('href="/services/packaging-design/"'), 'home footer exposes new service');
    const existingServiceHtml = fs.readFileSync(path.join(dist, 'services', 'visual-identity', 'index.html'), 'utf8');
    assert.ok(existingServiceHtml.includes('href="/services/packaging-design/"'), 'other service pages link new service in خدمات أخرى');
    assert.ok(parseMeta(existingServiceHtml).name('google-site-verification') === DEFAULT_GOOGLE_SITE_VERIFICATION);

    // Landing page with no description derives a unique description from its body text.
    const landingHtml = fs.readFileSync(path.join(dist, 'ramadan-offer', 'index.html'), 'utf8');
    const landingMeta = parseMeta(landingHtml);
    assert.equal(landingMeta.title, 'عرض رمضان للتسويق الرقمي | رقيم');
    assert.ok(landingMeta.name('description').length >= 50);
    assert.ok(landingMeta.name('description').startsWith('نقدّم في رقيم'));
    assert.ok(landingMeta.name('description').length <= 160);
    assert.match(landingMeta.canonical, /^https:\/\/raqeem-website\.pages\.dev\/ramadan-offer\/$/);

    // Draft built as noindex preview; private not built; explicit noindex respected and excluded from sitemap.
    const draftHtml = fs.readFileSync(path.join(dist, 'articles', 'draft-article', 'index.html'), 'utf8');
    assert.match(parseMeta(draftHtml).name('robots'), /noindex/);
    assert.ok(parseMeta(draftHtml).name('google-site-verification') === DEFAULT_GOOGLE_SITE_VERIFICATION);
    assert.ok(!fs.existsSync(path.join(dist, 'articles', 'private-item', 'index.html')), 'private item not built');
    assert.ok(!fs.existsSync(path.join(dist, 'private-item', 'index.html')), 'private item not built at root');
    const hiddenHtml = fs.readFileSync(path.join(dist, 'hidden-offer', 'index.html'), 'utf8');
    assert.match(parseMeta(hiddenHtml).name('robots'), /noindex/);
    assert.equal(parseMeta(hiddenHtml).canonical, 'https://raqeem-website.pages.dev/hidden-offer/');

    // Hand-written page auto-discovered, metadata/schema/verification injected, added to sitemap.
    const aboutHtml = fs.readFileSync(path.join(dist, 'about', 'index.html'), 'utf8');
    const aboutMeta = parseMeta(aboutHtml);
    assert.equal(aboutMeta.title, 'من نحن | رقيم');
    assert.ok(aboutMeta.name('description').startsWith('رقيم وكالة إبداعية'), 'description derived from first paragraph');
    assert.equal(aboutMeta.canonical, 'https://raqeem-website.pages.dev/about/');
    assert.equal(aboutMeta.prop('og:image'), 'https://raqeem-website.pages.dev/assets/og/home.jpg');
    assert.equal(aboutMeta.name('google-site-verification'), DEFAULT_GOOGLE_SITE_VERIFICATION);
    assert.ok(parseJsonLd(aboutHtml).nodes.some((n) => n['@type'] === 'WebPage'));
    assert.ok(parseJsonLd(aboutHtml).nodes.some((n) => n['@type'] === 'BreadcrumbList'));

    // Every built HTML file still has exactly one verification tag and all internal links resolve.
    const allHtml = walk(dist, (p) => p.endsWith('.html'));
    for (const file of allHtml) {
      const html = fs.readFileSync(file, 'utf8');
      const meta = parseMeta(html);
      assert.equal(meta.metaCount('name', 'google-site-verification'), 1, `${path.relative(dist, file)} verification count`);
      assert.equal(meta.name('google-site-verification'), DEFAULT_GOOGLE_SITE_VERIFICATION);
    }

    const server = await startServer(dist);
    try {
      const checked = new Set();
      for (const page of ['/articles/design-guide/', '/services/packaging-design/', '/ramadan-offer/', '/about/', '/articles/', '/']) {
        const res = await fetch(server.base + page);
        assert.equal(res.status, 200, `${page} status`);
        const html = await res.text();
        for (const raw of collectUrls(html)) {
          if (/^(#|mailto:|tel:|https?:\/\/(?!raqeem-website\.pages\.dev))/i.test(raw)) continue;
          let target;
          try { target = new URL(raw.replace(/^https:\/\/raqeem-website\.pages\.dev/, ''), server.base + page); } catch { continue; }
          if (target.origin !== server.base) continue;
          target.hash = '';
          if (target.pathname.startsWith('/assets/')) continue; // assets are not copied into this minimal fixture
          if (checked.has(target.pathname)) continue;
          const r = await fetch(server.base + target.pathname);
          checked.add(target.pathname);
          assert.equal(r.status, 200, `${page} internal link ${raw} -> ${target.pathname}`);
        }
      }
      assert.ok(checked.size > 10);
    } finally {
      await server.close();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Google verification token can be overridden at build time without duplicating the tag', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raqeem-verify-env-'));
  try {
    fs.mkdirSync(path.join(tmp, 'tools'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'assets', 'js'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'privacy'), { recursive: true });
    for (const f of ['build.mjs', 'site-data.mjs', 'seo.mjs', 'content.mjs']) {
      fs.copyFileSync(path.join(ROOT, 'tools', f), path.join(tmp, 'tools', f));
    }
    for (const f of ['portfolio-data.js', 'portfolio-opt.js']) {
      fs.copyFileSync(path.join(ROOT, 'assets', 'js', f), path.join(tmp, 'assets', 'js', f));
    }
    for (const f of ['index.html', '_headers', '_redirects']) {
      fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    }
    fs.copyFileSync(path.join(ROOT, 'privacy', 'index.html'), path.join(tmp, 'privacy', 'index.html'));
    execFileSync(process.execPath, [path.join(tmp, 'tools', 'build.mjs')], {
      cwd: tmp,
      env: { ...process.env, SITE_URL: '', GOOGLE_SITE_VERIFICATION: 'override-token-123' },
      stdio: 'pipe'
    });
    const html = fs.readFileSync(path.join(tmp, 'dist', 'index.html'), 'utf8');
    const meta = parseMeta(html);
    assert.equal(meta.metaCount('name', 'google-site-verification'), 1);
    assert.equal(meta.name('google-site-verification'), 'override-token-123');
    assert.ok(!html.includes(DEFAULT_GOOGLE_SITE_VERIFICATION));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
