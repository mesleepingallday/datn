/**
 * `GET /t/:code?date=…[&from&to]`: the public page a shared trip link opens
 * when the app is not installed. One small self-contained HTML card, no JS.
 */
import { buildTripLink, formatVnLocal, parseTripParams, type RunDetailDto, type StopEstimateDto } from '@vr/core';
import { listStations, type Db } from '@vr/db';
import type { Hono } from 'hono';
import type { LiveService } from '../live/service';

export type ShareRouteDeps = {
  db: Db;
  live: LiveService;
  now: () => Date;
  /** Public base of share links (`PUBLIC_BASE_URL`); null: derived from the request. */
  publicBase: string | null;
};

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const hhmm = (iso: string | null): string => (iso ? formatVnLocal(new Date(iso)).slice(11) : '—');

/** A time to expect, or only the earliest possible one. */
const timeText = (expected: string | null, notBefore: string | null): string =>
  expected ? hhmm(expected) : notBefore ? `sớm nhất ${hhmm(notBefore)}` : '—';
const departure = (s: StopEstimateDto): string => timeText(s.expectedAt, s.notBefore);
const arrival = (s: StopEstimateDto): string => timeText(s.expectedArriveAt, s.arriveNotBefore);

function statusText(run: RunDetailDto): string {
  switch (run.status) {
    case 'not_started':
      return 'Chưa khởi hành';
    case 'on_time':
      // Nobody has reported on it: it is only taken to run to the timetable.
      return run.basis === 'reported' ? 'Đúng giờ' : 'Theo lịch';
    case 'delayed':
      return `Trễ ${run.delayMin} phút`;
    case 'stopped':
      return run.expectedResumeAt ? `Đang dừng, dự kiến chạy lại ${hhmm(run.expectedResumeAt)}` : 'Đang dừng';
    case 'arrived':
      return 'Đã đến ga cuối';
  }
}

function page(title: string, description: string, body: string, url: string, status = 200): Response {
  const html = `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}">
<meta name="description" content="${esc(description)}">
<style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f4f1ea;color:#1c1b19}
main{max-width:28rem;margin:2rem auto;padding:1.5rem;background:#fff;border-radius:16px;box-shadow:0 1px 4px #0002}
h1{margin:0 0 .25rem;font-size:1.6rem}.muted{color:#6b665c;font-size:.9rem}
.status{font-size:1.2rem;font-weight:600;margin:1rem 0}.late{color:#b3261e}.ok{color:#1b6e3a}
table{width:100%;border-collapse:collapse;margin:1rem 0}td{padding:.35rem 0;border-top:1px solid #eee}td:last-child{text-align:right}
.btn{display:block;text-align:center;background:#1c1b19;color:#fff;padding:.8rem;border-radius:12px;text-decoration:none;font-weight:600}
</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

export function registerShareRoutes(app: Hono, deps: ShareRouteDeps): void {
  app.get('/t/:code', async (c) => {
    const url = c.req.url;
    const notFound = () =>
      page('Không tìm thấy chuyến tàu', 'Liên kết không hợp lệ hoặc chuyến tàu không còn.', '<h1>Không tìm thấy chuyến tàu</h1><p class="muted">Liên kết không hợp lệ hoặc chuyến tàu không còn.</p>', url, 404);
    const trip = parseTripParams(c.req.param('code'), { date: c.req.query('date'), from: c.req.query('from'), to: c.req.query('to') });
    if (!trip) return notFound();
    const res = await deps.live.trainLive(trip.code, trip.service);
    if (!res.ok) return notFound();
    const run = res.value;
    const names = new Map((await listStations(deps.db)).map((s) => [s.code, s.nameVi]));
    const name = (code: string) => names.get(code) ?? code;
    const from = trip.from && run.stops.some((s) => s.stationCode === trip.from) ? trip.from : run.originCode;
    const to = trip.to && run.stops.some((s) => s.stationCode === trip.to) ? trip.to : run.terminusCode;
    const stop = (code: string): StopEstimateDto | undefined => run.stops.find((s) => s.stationCode === code);

    const title = `Tàu ${run.trainCode} · ${name(from)} → ${name(to)}`;
    const status = statusText(run);
    const description = `Ngày ${run.serviceDate}. ${status}.`;
    const row = (label: string, s: StopEstimateDto | undefined, time: (s: StopEstimateDto) => string) =>
      s ? `<tr><td>${esc(label)} ${esc(name(s.stationCode))}</td><td>${time(s)}${s.delayMin > 0 ? ` <span class="late">(+${s.delayMin}′)</span>` : ''}</td></tr>` : '';
    const appLink = `vr://train/${encodeURIComponent(run.trainCode)}?${new URLSearchParams({
      service: run.serviceDate,
      ...(trip.from ? { from: trip.from } : {}),
      ...(trip.to ? { to: trip.to } : {}),
    }).toString()}`;
    const canonical = deps.publicBase ? buildTripLink(deps.publicBase, trip) : url;
    const cls = run.status === 'delayed' || run.status === 'stopped' ? 'late' : run.status === 'on_time' && run.basis === 'reported' ? 'ok' : '';
    const { demo } = await deps.live.clock();
    const next = run.nextStop;
    const place = run.atStationCode
      ? `<div>Đang ở ga <b>${esc(name(run.atStationCode))}</b></div>`
      : next
        ? `<div>Ga kế tiếp: <b>${esc(name(next.stationCode))}</b>, đến ${arrival(next)}</div>`
        : '';
    const body = `<h1>Tàu ${esc(run.trainCode)}</h1>
<div class="muted">${esc(name(from))} → ${esc(name(to))} · ngày ${esc(run.serviceDate)}</div>
<div class="status ${cls}">${esc(status)}</div>
${place}
<table>${row('Đi', stop(from), departure)}${row('Đến', stop(to), arrival)}</table>
<a class="btn" href="${esc(appLink)}">Mở trong ứng dụng</a>
<p class="muted">Dữ liệu lúc ${esc(formatVnLocal(deps.now()).slice(11))} (giờ Việt Nam). Tải lại trang để cập nhật.</p>${demo ? '\n<p class="muted">Bản demo: tình hình chạy tàu là mô phỏng.</p>' : ''}`;
    return page(title, description, body, canonical);
  });
}
