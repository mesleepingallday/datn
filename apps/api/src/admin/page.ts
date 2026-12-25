/** The admin web app (`apps/admin`, built by Vite with base `/admin/`), served at `/admin`. */
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';

export const ADMIN_DIST = fileURLToPath(new URL('../../../admin/dist', import.meta.url));

const NOT_BUILT = `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<title>Trang quản trị chưa được dựng</title>
<h1>Trang quản trị chưa được dựng</h1>
<p>Chạy <code>pnpm admin:build</code> ở thư mục gốc của dự án, rồi tải lại trang này.</p>
</html>
`;

/** For all of `/admin/*`. Register it after `adminGate`, so that a refusal carries no header an unknown route lacks. */
export const adminHeaders = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:'],
    frameAncestors: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
  },
  strictTransportSecurity: false, // the page is plain HTTP on localhost
});

async function readIndex(distDir: string): Promise<string | null> {
  try {
    return await readFile(join(distDir, 'index.html'), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/** Files under `distDir`, and `index.html` for the app's own paths. Reads the disk per request: a build needs no restart. */
export function registerAdminPage(app: Hono, distDir: string): void {
  // Not `root`: serveStatic logs an error at start for a root that does not exist, as before the first build.
  // It refuses `..`, backslashes and encoded paths before it calls this.
  const file = serveStatic({ rewriteRequestPath: (path) => join(distDir, path.slice('/admin'.length)) });

  app.get(
    '/admin/assets/*',
    async (c, next) => {
      await next();
      if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable'); // Vite puts a hash in the name
    },
    file,
    (c) => c.notFound(),
  );

  app.get(
    '/admin/*',
    async (c, next) => {
      await next();
      // Also for /admin/index.html, which is served as a file.
      if (c.res.headers.get('content-type')?.startsWith('text/html')) c.header('Cache-Control', 'no-store');
    },
    async (c, next) => {
      if (extname(c.req.path) !== '') return file(c, next);
      const index = await readIndex(distDir);
      return index === null ? c.html(NOT_BUILT, 503) : c.html(index);
    },
  );
}
