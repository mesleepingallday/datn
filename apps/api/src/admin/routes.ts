import type { AdminMeDto } from '@vr/core';
import type { Db } from '@vr/db';
import type { Hono } from 'hono';
import type { Auth } from '../auth/auth';
import type { DemoClock } from '../clock';
import type { IngestRunner } from '../ingest/runner';
import type { LiveService } from '../live/service';
import { requireAdmin } from './access';
import { registerAccountRoutes } from './accounts';
import { registerOverviewRoute } from './overview';

export type AdminDeps = {
  db: Db;
  auth: Auth | null;
  /** `ADMIN_EMAILS`: the accounts that are operators. */
  emails: string[];
  /** Real time (never the demo clock). */
  realNow: () => Date;
  live: LiveService;
  clock: DemoClock | null;
  ingest: IngestRunner | undefined;
};

/** `/admin/api/*`. Register it after `adminGate` and before the page. */
export function registerAdminRoutes(app: Hono, deps: AdminDeps): void {
  app.use(
    '/admin/api/*',
    async (c, next) => {
      await next();
      c.header('Cache-Control', 'no-store'); // accounts and the log are personal data; errors too
    },
    requireAdmin(deps),
  );

  app.get('/admin/api/me', (c) => {
    const { name, email } = c.get('user');
    return c.json({ name, email } satisfies AdminMeDto);
  });
  registerOverviewRoute(app, deps);
  registerAccountRoutes(app, deps);

  // Last: an unknown path here must not fall through to the page.
  app.all('/admin/api/*', (c) => c.notFound());
}
