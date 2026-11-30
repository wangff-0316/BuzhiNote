import http from 'node:http';
import fs from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyWeRead } from './src/worker.js';

const root = resolve(fileURLToPath(new URL('./public', import.meta.url)));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const localOnly = ['127.0.0.1','localhost','::1'].includes(host);
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
};
http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/weread') {
    if (!localOnly || process.env.WEREAD_PROXY_ENABLED !== 'true') {res.writeHead(503,{...securityHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify({errcode:-1,errmsg:'本地同步尚未启用；仅可信本机且明确配置时可用。'}));return;}
    if (req.method !== 'POST') {res.writeHead(405, securityHeaders);res.end('Method not allowed');return;}
    const pieces = [];
    let length = 0;
    for await (const piece of req) {
      length += piece.length;
      if (length > 8192) { res.writeHead(413); res.end(); return; }
      pieces.push(piece);
    }
    const request = new Request(`http://${req.headers.host}${url.pathname}`, {
      method: req.method, headers: req.headers, body: Buffer.concat(pieces)
    });
    const response = await proxyWeRead(request);
    res.writeHead(response.status, { ...securityHeaders, ...Object.fromEntries(response.headers) });
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  let path;
  try { path = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); }
  catch { res.writeHead(400, securityHeaders); res.end('Bad request'); return; }
  if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403); res.end(); return; }
  try {
    const data = await fs.readFile(path);
    res.writeHead(200, { ...securityHeaders, 'Content-Type': (types[extname(path)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(port, host, () => console.log(`BuzhiNote 开发预览: http://localhost:${port}`));
