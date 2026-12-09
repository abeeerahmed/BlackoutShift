import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

const gzipAsync = promisify(gzip);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
  '.apk': 'application/vnd.android.package-archive',
};

const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.mjs', '.json', '.webmanifest', '.svg']);

const PUBLIC_ROOT_FILES = new Set([
  '/index.html',
  '/style.css',
  '/manifest.json',
  '/sw.js',
]);
const PUBLIC_DIR_PREFIXES = ['/src/', '/assets/'];
const ROOT_REALPATH = await fs.realpath(__dirname);

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function isAllowedPublicPath(relPath) {
  if (relPath.includes('\0') || relPath.includes('\\')) return false;
  const segments = relPath.split('/');
  if (segments.some((seg) => seg === '..' || seg.startsWith('.'))) return false;
  if (PUBLIC_ROOT_FILES.has(relPath)) return true;
  return PUBLIC_DIR_PREFIXES.some((prefix) => relPath.startsWith(prefix));
}

function getCacheControl(relPath) {
  if (relPath.startsWith('/assets/')) {
    return 'public, max-age=86400';
  }
  return 'no-cache';
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {
        ...SECURITY_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
        Allow: 'GET, HEAD',
      });
      res.end('Method Not Allowed');
      return;
    }

    const reqUrl = new URL(req.url || '/', 'http://localhost');
    let relPath;
    try {
      relPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    if (relPath === '/') relPath = '/index.html';

    if (!isAllowedPublicPath(relPath)) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const resolved = path.resolve(__dirname, `.${relPath}`);
    if (!resolved.startsWith(__dirname + path.sep)) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const realFile = await fs.realpath(resolved).catch(() => null);
    if (!realFile || !realFile.startsWith(ROOT_REALPATH + path.sep)) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const stat = await fs.stat(realFile).catch(() => null);
    if (!stat || !stat.isFile()) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(realFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
    const cacheControl = getCacheControl(relPath);

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, {
        ...SECURITY_HEADERS,
        ETag: etag,
        'Cache-Control': cacheControl,
      });
      res.end();
      return;
    }

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    const canGzip =
      COMPRESSIBLE_EXTS.has(ext) &&
      stat.size >= 1024 &&
      /\bgzip\b/i.test(acceptEncoding);

    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      ETag: etag,
      'Cache-Control': cacheControl,
    };
    if (COMPRESSIBLE_EXTS.has(ext)) {
      headers.Vary = 'Accept-Encoding';
    }
    if (ext === '.apk') {
      headers['Content-Disposition'] = 'attachment; filename="BLACKOUT-SHIFT.apk"';
    }

    if (req.method === 'HEAD') {
      if (!canGzip) headers['Content-Length'] = stat.size;
      res.writeHead(200, headers);
      res.end();
      return;
    }

    const raw = await fs.readFile(realFile);
    if (canGzip) {
      const zipped = await gzipAsync(raw);
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = zipped.length;
      res.writeHead(200, headers);
      res.end(zipped);
      return;
    }

    headers['Content-Length'] = raw.length;
    res.writeHead(200, headers);
    res.end(raw);
  } catch {
    res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`BLACKOUT SHIFT running at http://localhost:${PORT}`);
});
