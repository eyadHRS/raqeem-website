import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { WORK_ORDER, SERVICES } from '../tools/site-data.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');

function runBuild(extraEnv = {}) {
  return execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build.mjs')], {
    cwd: ROOT,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    stdio: 'pipe'
  });
}

function walkFiles(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(p, base, out);
    else out.push(path.relative(base, p).replace(/\\/g, '/'));
  }
  return out;
}

function treeHash(dir, ignoreTop = []) {
  const ignore = new Set(ignoreTop);
  const hash = crypto.createHash('sha256');
  for (const rel of walkFiles(dir).sort()) {
    if (ignore.has(rel.split('/')[0])) continue;
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(path.join(dir, rel)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function parsePortfolioSources() {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/js/portfolio-data.js'), 'utf8'), ctx, { filename: 'portfolio-data.js' });
  const sources = new Set();
  const visit = (obj) => {
    if (!obj) return;
    if (Array.isArray(obj)) { obj.forEach(visit); return; }
    if (typeof obj === 'object') {
      if (typeof obj.src === 'string') sources.add(obj.src);
      for (const v of Object.values(obj)) visit(v);
    }
  };
  visit(ctx.window.RAQEEM_PORTFOLIO);
  return [...sources];
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) runBuild();

test('dist output contains the full production site and excludes development files', () => {
  const expectedTop = ['404.html', '_headers', '_redirects', 'assets', 'index.html', 'privacy', 'robots.txt', 'services', 'site.webmanifest', 'sitemap.txt', 'sitemap.xml', 'work'];
  assert.deepEqual(fs.readdirSync(DIST).sort(), expectedTop);

  for (const rel of ['index.html', 'privacy/index.html', '404.html', 'sitemap.xml', 'robots.txt', 'site.webmanifest', '_headers', '_redirects', 'assets/js/analytics-config.js']) {
    assert.ok(fs.existsSync(path.join(DIST, rel)), `${rel} present in dist`);
  }
  for (const id of WORK_ORDER) {
    assert.ok(fs.existsSync(path.join(DIST, 'work', id, 'index.html')), `work/${id} present in dist`);
  }
  for (const s of SERVICES) {
    assert.ok(fs.existsSync(path.join(DIST, 'services', s.slug, 'index.html')), `services/${s.slug} present in dist`);
  }

  for (const dev of ['tools', 'tests', 'README.md', 'package.json', 'package-lock.json', 'wrangler.jsonc', '.assetsignore', '.git', '.gitignore', 'node_modules']) {
    assert.ok(!fs.existsSync(path.join(DIST, dev)), `development path excluded from dist: ${dev}`);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'wrangler.jsonc')), 'Workers config removed from repo');
  assert.ok(!fs.existsSync(path.join(ROOT, '.assetsignore')), 'Workers assetsignore removed from repo');

  // Every source asset is copied, and every original artwork fallback referenced by portfolio data exists in dist.
  const rootAssets = walkFiles(path.join(ROOT, 'assets')).sort();
  const distAssets = walkFiles(path.join(DIST, 'assets')).sort();
  for (const rel of rootAssets) {
    assert.ok(distAssets.includes(rel), `asset copied to dist: assets/${rel}`);
  }
  for (const rel of parsePortfolioSources()) {
    assert.ok(fs.existsSync(path.join(DIST, rel)), `portfolio fallback asset in dist: ${rel}`);
  }
});

test('repeated builds are deterministic and never modify source files', () => {
  const sourceBefore = treeHash(ROOT, ['dist', 'node_modules', '.git']);
  const firstBuild = treeHash(DIST);
  runBuild();
  const secondBuild = treeHash(DIST);
  const sourceAfter = treeHash(ROOT, ['dist', 'node_modules', '.git']);

  assert.equal(secondBuild, firstBuild, 'repeated builds produce identical dist output');
  assert.equal(sourceAfter, sourceBefore, 'source files remain unchanged by build');
});
