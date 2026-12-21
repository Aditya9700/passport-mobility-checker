import { snapshot } from './snapshot.mjs';
import { render } from '../apps/api/public.ts';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const production = process.argv.includes('--production');
const api = process.argv.includes('--api');
const root = fileURLToPath(new URL(production ? '../dist/' : '../apps/web/', import.meta.url));
const port = Number(process.env.PORT || 3000);
const host = api ? '127.0.0.1' : process.env.HOST || '127.0.0.1';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};
createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const page =
      /^\/(?:$|index\.html$|robots\.txt$|sitemap\.xml$|(?:about|methodology|passports|passport-rankings|visa-requirements)(?:\/|$))/.test(
        pathname,
      );
    if (page && !api) {
      const result = render(pathname, [], false, snapshot(pathname));
      if (result.location) res.setHeader('Location', result.location);
      const body =
        production && result.status === 200
          ? await readFile(
              resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : '')),
            )
          : result.body;
      res
        .writeHead(result.status, { 'Content-Type': result.type, 'Cache-Control': 'no-store' })
        .end(body);
      return;
    }
    if (api && (page || pathname.startsWith('/api/v1/'))) {
      try {
        const target = new URL(req.url, 'http://127.0.0.1:3001');
        if (target.origin !== 'http://127.0.0.1:3001') return res.writeHead(400).end();
        const upstream = await fetch(target, {
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
          headers: req.headers['if-none-match']
            ? { 'If-None-Match': req.headers['if-none-match'] }
            : {},
        });
        const body = await upstream.text();
        for (const key of ['content-type', 'cache-control', 'etag', 'location', 'x-robots-tag']) {
          if (upstream.headers.has(key)) res.setHeader(key, upstream.headers.get(key));
        }
        res.writeHead(upstream.status).end(body);
      } catch {
        res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
      }
      return;
    }
    const file = resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
    if (!file.startsWith(resolve(root) + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) throw new Error('Not a file');
    let body = await readFile(file);
    if (api && file.endsWith('index.html'))
      body = Buffer.from(body.toString().replace('<html lang="en">', '<html lang="en" data-api>'));
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (error) {
    res.writeHead(error instanceof URIError ? 400 : 404).end('Not found');
  }
}).listen(port, host, () => console.log(`Passport Clarity: http://${host}:${port}`));
