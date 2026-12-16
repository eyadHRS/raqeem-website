/* ==========================================================================
   Generates social preview images (1200x630 JPEG), optimized brand WebP
   versions and application icons from existing brand assets.

   Run manually after changing brand artwork: node tools/generate-brand-assets.mjs
   Requires the devDependency `sharp` (npm install).
   ========================================================================== */

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { BRAND, WORK_META, WORK_ORDER, SERVICES } from './site-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OG_DIR = path.join(ROOT, 'assets', 'og');
const OPT_SITE = path.join(ROOT, 'assets', 'site');
const ICONS = path.join(ROOT, 'assets', 'icons');
for (const d of [OG_DIR, OPT_SITE, ICONS]) fs.mkdirSync(d, { recursive: true });

/* Load portfolio data + optimized manifest */
const sandbox = { window: {} };
for (const f of ['assets/js/portfolio-data.js', 'assets/js/portfolio-opt.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
}
const CATEGORIES = sandbox.window.RAQEEM_PORTFOLIO.categories;
const OPT = sandbox.window.RAQEEM_OPT.images;
const BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const srcOf = (obj) => (OPT[obj.src] && path.join(ROOT, OPT[obj.src].full)) || path.join(ROOT, obj.src);

const PAPER = '#F2EFE8';
const PAPER2 = '#E9E5DB';
const GREEN = '#0F5132';
const INK = '#1B1B19';

function bgSvg({ variant = 'standard' } = {}) {
  if (variant === 'privacy') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <rect width="1200" height="630" fill="${PAPER}"/>
      <rect x="72" y="72" width="1056" height="486" fill="none" stroke="${GREEN}" stroke-width="2" opacity="0.35"/>
      <rect x="72" y="72" width="10" height="486" fill="${GREEN}"/>
      <rect x="72" y="500" width="230" height="2" fill="${GREEN}" opacity="0.55"/>
      <rect x="1046" y="112" width="18" height="18" fill="${GREEN}" transform="rotate(45 1055 121)"/>
      <rect x="1080" y="146" width="18" height="18" fill="${GREEN}" transform="rotate(45 1089 155)"/>
    </svg>`;
  }
  if (variant === 'home') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <rect width="1200" height="630" fill="${PAPER}"/>
      <rect x="670" y="54" width="476" height="240" fill="${PAPER2}"/>
      <rect x="670" y="54" width="4" height="240" fill="${GREEN}"/>
      <rect x="670" y="342" width="300" height="2" fill="${GREEN}" opacity="0.5"/>
      <rect x="1076" y="486" width="16" height="16" fill="${GREEN}" transform="rotate(45 1084 494)"/>
      <rect x="1104" y="514" width="16" height="16" fill="${GREEN}" transform="rotate(45 1112 522)"/>
      <rect x="78" y="580" width="420" height="2" fill="${GREEN}" opacity="0.35"/>
    </svg>`;
  }
  if (variant === 'portfolio') {
    // Centered 630x630 safe area: all essential content stays inside the square
    // that WhatsApp may show during initial preview rendering.
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
      <rect width="1200" height="630" fill="${PAPER}"/>
      <rect x="285" y="0" width="630" height="630" fill="${GREEN}"/>
      <rect x="78" y="96" width="2" height="438" fill="${GREEN}" opacity="0.35"/>
      <rect x="1120" y="96" width="2" height="438" fill="${GREEN}" opacity="0.35"/>
      <rect x="78" y="70" width="120" height="2" fill="${GREEN}" opacity="0.35"/>
      <rect x="1002" y="70" width="120" height="2" fill="${GREEN}" opacity="0.35"/>
      <rect x="128" y="500" width="14" height="14" fill="${GREEN}" transform="rotate(45 135 507)"/>
      <rect x="152" y="524" width="14" height="14" fill="${GREEN}" transform="rotate(45 159 531)"/>
      <rect x="1058" y="500" width="14" height="14" fill="${GREEN}" transform="rotate(45 1065 507)"/>
      <rect x="1034" y="524" width="14" height="14" fill="${GREEN}" transform="rotate(45 1041 531)"/>
    </svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="${PAPER}"/>
    <rect x="54" y="54" width="402" height="522" fill="${PAPER2}"/>
    <rect x="54" y="54" width="4" height="522" fill="${GREEN}"/>
    <rect x="520" y="96" width="560" height="2" fill="${GREEN}" opacity="0.45"/>
    <rect x="520" y="532" width="168" height="2" fill="${GREEN}" opacity="0.45"/>
    <rect x="1090" y="520" width="16" height="16" fill="${GREEN}" transform="rotate(45 1098 528)"/>
    <rect x="1118" y="548" width="16" height="16" fill="${GREEN}" transform="rotate(45 1126 556)"/>
  </svg>`;
}

/* Trim transparent/white padding from the existing logo without redrawing it. */
let logoBuffer;
async function getLogo() {
  if (logoBuffer) return logoBuffer;
  const src = path.join(ROOT, 'assets/images', 'لوجو-03.png');
  const trimmed = await sharp(src).trim({ threshold: 12 }).png().toBuffer();
  logoBuffer = trimmed;
  return trimmed;
}

/* Re-color the existing logo alpha mask with the brand paper color for green fields. */
async function getPaperLogo(width) {
  const trimmed = await getLogo();
  const { data, info } = await sharp(trimmed)
    .resize({ width, withoutEnlargement: false })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = 242;
    out[i + 1] = 239;
    out[i + 2] = 232;
    out[i + 3] = data[i + 3];
  }
  const buf = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  return { buf, w: info.width, h: info.height };
}

async function makeOg(name, { variant = 'standard', artwork = null, artworkBox = { left: 84, top: 84, width: 342, height: 462 }, artworkBg = { r: 233, g: 229, b: 219, alpha: 1 } } = {}) {
  const canvas = sharp(Buffer.from(bgSvg({ variant }))).png();
  const layers = [];

  if (variant === 'portfolio') {
    if (!artwork) throw new Error(`portfolio OG ${name} requires artwork`);
    const logo = await getPaperLogo(320);
    const art = await sharp(artwork)
      .resize({ width: 300, height: 375, fit: 'contain', background: artworkBg })
      .png().toBuffer();
    const artMeta = await sharp(art).metadata();
    const gap = 18;
    const top = Math.round((630 - (logo.h + gap + artMeta.height)) / 2);
    layers.push({ input: logo.buf, left: Math.round(600 - logo.w / 2), top });
    layers.push({ input: art, left: Math.round(600 - artMeta.width / 2), top: top + logo.h + gap });
    await canvas.composite(layers).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(path.join(OG_DIR, name));
    return;
  }

  if (artwork) {
    const box = artworkBox;
    const art = await sharp(artwork)
      .resize({ width: box.width, height: box.height, fit: 'contain', background: artworkBg })
      .png().toBuffer();
    const meta = await sharp(art).metadata();
    const left = box.left + Math.round((box.width - meta.width) / 2);
    const top = box.top + Math.round((box.height - meta.height) / 2);
    layers.push({ input: art, left, top });
  }

  if (variant === 'privacy') {
    const logo = await sharp(await getLogo()).resize({ width: 640, withoutEnlargement: false }).png().toBuffer();
    const m = await sharp(logo).metadata();
    layers.push({ input: logo, left: Math.round((1200 - m.width) / 2), top: Math.round((630 - m.height) / 2) - 20 });
  } else if (variant === 'home') {
    const logo = await sharp(await getLogo()).resize({ width: 360, withoutEnlargement: false }).png().toBuffer();
    const m = await sharp(logo).metadata();
    layers.push({ input: logo, left: 720 + Math.round((360 - m.width) / 2), top: 54 + Math.round((240 - m.height) / 2) });
  } else {
    const logo = await sharp(await getLogo()).resize({ width: 420, withoutEnlargement: false }).png().toBuffer();
    const m = await sharp(logo).metadata();
    layers.push({ input: logo, left: 640 + Math.round((420 - m.width) / 2), top: 205 + Math.round((220 - m.height) / 2) });
  }

  await canvas.composite(layers).jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(path.join(OG_DIR, name));
}

/* Resolve artwork files */
function categoryCover(id) { return srcOf(BY_ID[id].cover); }
function categoryWork(id, idx) {
  const cat = BY_ID[id];
  if (cat.type === 'carousel') return srcOf(cat.projects[idx].cover);
  return srcOf(cat.works[idx] || cat.works[0]);
}

async function main() {
  /* OG images — one unique 1200x630 image per indexable route */
  await makeOg('home.jpg', {
    variant: 'home',
    artwork: path.join(ROOT, 'assets/images/Home Page.png'),
    artworkBox: { left: 66, top: 286, width: 620, height: 300 },
    artworkBg: { r: 242, g: 239, b: 232, alpha: 1 }
  });
  await makeOg('privacy.jpg', { variant: 'privacy' });

  for (const id of WORK_ORDER) {
    if (!BY_ID[id]) continue;
    if (id === 'law') {
      // Dedicated legal-sector composition using an existing law portfolio artwork
      // (professional lawyer portrait) in the square-crop-safe portfolio layout.
      await makeOg('work-law.jpg', {
        variant: 'portfolio',
        artwork: path.join(ROOT, 'assets', 'صور للمجالات', 'محاماة', 'Artboard 1-31.png')
      });
    } else {
      // All portfolio OG images share the square-crop-safe centered layout.
      await makeOg(`work-${id}.jpg`, { variant: 'portfolio', artwork: categoryCover(id) });
    }
  }

  for (const s of SERVICES) {
    const art = s.ogArtwork;
    const artwork = art.type === 'project'
      ? srcOf(BY_ID[art.category].projects[art.index].cover)
      : categoryWork(art.category, art.index);
    await makeOg(`service-${s.slug}.jpg`, { artwork });
  }

  /* Optimized brand WebP (transparent logo, visually identical) */
  const logo3 = path.join(ROOT, 'assets/images', 'لوجو-03.png');
  const logo1 = path.join(ROOT, 'assets/images', 'لوجو-01.png');
  await sharp(logo3).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 90, effort: 5 }).toFile(path.join(OPT_SITE, 'logo-03.webp'));
  await sharp(logo1).resize({ width: 520, withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 90, effort: 5 }).toFile(path.join(OPT_SITE, 'logo-01.webp'));

  /* Application icons derived from the existing Icon.png */
  const icon = path.join(ROOT, 'assets/icons/Icon.png');
  await sharp(icon).resize(180, 180).png({ compressionLevel: 9 }).toFile(path.join(ICONS, 'apple-touch-icon.png'));
  await sharp(icon).resize(192, 192).png({ compressionLevel: 9 }).toFile(path.join(ICONS, 'icon-192.png'));
  await sharp(icon).resize(512, 512).png({ compressionLevel: 9 }).toFile(path.join(ICONS, 'icon-512.png'));

  const count = fs.readdirSync(OG_DIR).filter((f) => f.endsWith('.jpg')).length;
  console.log(`Generated ${count} OG images (1200x630), optimized logos and app icons.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
