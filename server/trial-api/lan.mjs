import { readFile } from 'node:fs/promises';
import { request as requestUpstream } from 'node:http';
import { createServer } from 'node:https';
import { isIPv4 } from 'node:net';
import { extname, isAbsolute, relative, resolve } from 'node:path';

const {
  MAINTENANCE_LAN_HOST: host,
  MAINTENANCE_LAN_PREFIX: prefix,
  MAINTENANCE_LAN_CERT: certificatePath,
  MAINTENANCE_LAN_KEY: keyPath,
  MAINTENANCE_LAN_BUILD: buildPath,
} = process.env;
const port = Number(process.env.MAINTENANCE_LAN_PORT || 5443);
const apiPort = Number(process.env.MAINTENANCE_API_PORT || 8088);
const prefixLength = Number(prefix);
if (!isIPv4(host ?? '') || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  || !Number.isInteger(prefixLength) || prefixLength < 16 || prefixLength > 30
  || !certificatePath || !keyPath || !buildPath) {
  throw new Error('Set a private LAN IP, subnet prefix, TLS certificate, TLS key and built frontend path.');
}

const toNumber = (ip) => ip.split('.').reduce((number, octet) => (number * 256) + Number(octet), 0);
const mask = (0xffffffff << (32 - prefixLength)) >>> 0;
const network = toNumber(host) & mask;
const origin = `https://${host}:${port}`;
const build = resolve(buildPath);
const index = await readFile(resolve(build, 'index.html'));
const [cert, key] = await Promise.all([readFile(certificatePath), readFile(keyPath)]);
const adminRoutes = new Set(['/api/admin-login', '/api/admin-session', '/api/admin-logout', '/api/organizations', '/api/issue-key']);
const mediaTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

function reply(response, status, body, contentType = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  response.end(body);
}

const server = createServer({ cert, key, minVersion: 'TLSv1.2' }, async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  const peer = request.socket.remoteAddress;
  if (!peer || !isIPv4(peer) || (toNumber(peer) & mask) !== network || request.headers.host !== `${host}:${port}`) {
    reply(response, 403, 'Local network required');
    return;
  }
  let url, pathname;
  try {
    url = new URL(request.url, origin);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    reply(response, 400, 'Invalid URL');
    return;
  }

  const apiPath = pathname.replace(/\.php$/, '');
  if (peer !== host && (pathname === '/admin' || pathname.startsWith('/superadmin/') || adminRoutes.has(apiPath) || apiPath.startsWith('/api/admin/'))) {
    reply(response, 403, 'Superadmin is available from the host only');
    return;
  }

  if (pathname.startsWith('/api/')) {
    // The proxy checks the browser origin itself; the API only knows its loopback origins.
    if (request.headers.origin && request.headers.origin !== origin) {
      reply(response, 403, '{"error":"local_origin_required"}', 'application/json');
      return;
    }
    const headers = { ...request.headers, host: `127.0.0.1:${apiPort}` };
    delete headers.origin;
    const upstream = requestUpstream({
      hostname: '127.0.0.1', port: apiPort, path: url.pathname + url.search, method: request.method, headers,
    }, (result) => {
      const cookies = result.headers['set-cookie']?.map((cookie) => (/;\s*Secure/i.test(cookie) ? cookie : `${cookie}; Secure`));
      response.writeHead(result.statusCode, cookies ? { ...result.headers, 'set-cookie': cookies } : result.headers);
      result.pipe(response);
    });
    upstream.on('error', () => {
      if (response.headersSent) response.destroy();
      else reply(response, 502, '{"error":"api_unavailable"}', 'application/json');
    });
    response.on('close', () => { if (!response.writableEnded) upstream.destroy(); });
    request.pipe(upstream);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    reply(response, 405, 'Method not allowed');
    return;
  }
  const file = resolve(build, '.' + pathname);
  const fromRoot = relative(build, file);
  if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) {
    reply(response, 404, 'Not found');
    return;
  }
  const extension = extname(pathname);
  if (!extension) {
    reply(response, 200, request.method === 'HEAD' ? undefined : index, mediaTypes['.html']);
    return;
  }
  try {
    const content = await readFile(file);
    reply(response, 200, request.method === 'HEAD' ? undefined : content, mediaTypes[extension] ?? 'application/octet-stream');
  } catch {
    reply(response, 404, 'Not found');
  }
});

server.listen(port, host, () => console.log(`Maintenance LAN HTTPS listening at ${origin}`));
