// Local stand-in for the Cloudflare Pages worker, used only to check routes before deploy.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../_worker.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml',
};

function fileFor(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const full = path.join(root, p);
  if (!full.startsWith(root)) return null;
  if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  if (!path.extname(p) && fs.existsSync(full + '.html')) return full + '.html';
  return null;
}

const env = {
  ASSETS: {
    async fetch(req) {
      const u = new URL(req.url);
      const file = fileFor(u.pathname);
      if (!file) return new Response('Not found', { status: 404 });
      const body = fs.readFileSync(file);
      return new Response(body, { status: 200, headers: { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' } });
    },
  },
};

const server = http.createServer(async (req, res) => {
  const url = `http://127.0.0.1:${PORT}${req.url}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v) headers.set(k, Array.isArray(v) ? v.join(',') : v);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
  const response = await worker.fetch(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});

const PORT = Number(process.env.PORT || 8788);
server.listen(PORT, '127.0.0.1', () => console.log('dev server http://127.0.0.1:' + PORT));
