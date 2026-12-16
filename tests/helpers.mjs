import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function parseHeaderRules(root) {
  const file = path.join(root, '_headers');
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const rules = [];
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split('\n').filter((l) => l.trim() && !/^\s*#/.test(l));
    if (!lines.length) continue;
    const pattern = lines[0].trim();
    const headers = {};
    for (const line of lines.slice(1)) {
      const m = /^\s+([A-Za-z0-9-]+):\s*(.+)$/.exec(line);
      if (m) {
        const name = m[1];
        headers[name] = headers[name] ? headers[name] + ', ' + m[2].trim() : m[2].trim();
      }
    }
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    rules.push({ pattern, regex: new RegExp('^' + escaped + '$'), headers });
  }
  return rules;
}

function headersFor(rules, pathname) {
  const result = {};
  for (const rule of rules) {
    if (!rule.regex.test(pathname)) continue;
    for (const [name, value] of Object.entries(rule.headers)) {
      const existingKey = Object.keys(result).find((k) => k.toLowerCase() === name.toLowerCase());
      if (existingKey) result[existingKey] = result[existingKey] + ', ' + value;
      else result[name] = value;
    }
  }
  return result;
}

function parseRedirectRules(root) {
  const file = path.join(root, '_redirects');
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const rules = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [source, destination, status] = line.split(/\s+/);
    if (!source || !destination) continue;
    rules.push({ source, destination, status: Number(status) || 302 });
  }
  return rules;
}

export async function startServer(root) {
  const headerRules = parseHeaderRules(root);
  const redirectRules = parseRedirectRules(root);
  const server = http.createServer((req, res) => {
    const method = req.method || 'GET';
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400); return res.end('Bad request');
    }

    const redirect = redirectRules.find((r) => r.source === pathname);
    if (redirect) {
      const hdrs = headersFor(headerRules, pathname);
      res.writeHead(redirect.status, { ...hdrs, Location: redirect.destination, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(method === 'HEAD' ? undefined : `Redirecting to ${redirect.destination}`);
    }

    let rel = pathname.replace(/^\/+/, '');
    if (pathname.endsWith('/')) rel += 'index.html';
    let file = path.resolve(root, rel);
    const rootResolved = path.resolve(root);
    if (!file.startsWith(rootResolved + path.sep) && file !== rootResolved) {
      res.writeHead(403); return res.end('Forbidden');
    }
    const responseHeaders = headersFor(headerRules, pathname);
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        const notFound = path.join(rootResolved, '404.html');
        const body = fs.existsSync(notFound) ? fs.readFileSync(notFound) : Buffer.from('Not found');
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', ...responseHeaders });
        return res.end(method === 'HEAD' ? undefined : body);
      }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, ...responseHeaders });
      if (method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

export const decodeEntities = (s) => String(s)
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');

export function parseMeta(html) {
  const tags = [];
  const re = /<meta\s+([^>]*?)>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    const attrRe = /([A-Za-z0-9:-]+)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = attrRe.exec(m[1]))) attrs[a[1].toLowerCase()] = decodeEntities(a[2]);
    tags.push(attrs);
  }
  const byName = (key, value) => tags.filter((t) => t[key] === value);
  const one = (key, value) => {
    const list = byName(key, value);
    return list.length === 1 ? list[0].content : undefined;
  };
  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const canonicalMatch = /<link\s+[^>]*rel="canonical"[^>]*href="([^"]+)"[^>]*>/i.exec(html);
  const htmlTag = /<html\s+([^>]*)>/i.exec(html);
  return {
    tags,
    title: titleMatch ? decodeEntities(titleMatch[1].trim()) : undefined,
    canonical: canonicalMatch ? canonicalMatch[1] : undefined,
    htmlAttrs: htmlTag ? htmlTag[1] : '',
    metaCount: (key, value) => byName(key, value).length,
    prop: (p) => one('property', p),
    name: (n) => one('name', n)
  };
}

export function parseJsonLd(html) {
  const blocks = [];
  const re = /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) blocks.push(JSON.parse(m[1]));
  const nodes = [];
  for (const block of blocks) {
    if (Array.isArray(block['@graph'])) nodes.push(...block['@graph']);
    else if (Array.isArray(block)) nodes.push(...block);
    else nodes.push(block);
  }
  return { blocks, nodes };
}

export function collectUrls(html) {
  const urls = new Set();
  const add = (raw) => {
    const v = decodeEntities(raw.trim());
    if (!v || /^(#|mailto:|tel:|javascript:|data:)/i.test(v)) return;
    urls.add(v);
  };
  let m;
  const attrRe = /\b(?:href|src)="([^"]+)"/gi;
  while ((m = attrRe.exec(html))) add(m[1]);
  const srcsetRe = /\bsrcset="([^"]+)"/gi;
  while ((m = srcsetRe.exec(html))) {
    for (const part of m[1].split(',')) {
      const u = part.trim().split(/\s+/)[0];
      if (u) add(u);
    }
  }
  return [...urls];
}
