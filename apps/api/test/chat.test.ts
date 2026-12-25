import type { Train } from '@vr/core';
import { createDb, migrate, seedDataset, type Db, type StationInput } from '@vr/db';
import type { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { ScriptedLlm, type ScriptedStep } from '../src/assistant/fake-llm';
import { LlmError, type LlmEvent } from '../src/assistant/llm';
import { createApp } from '../src/app';
import { signUpAndConfirm, testAuth } from './auth-helpers';

const stations: StationInput[] = [
  { code: 'HN', nameVi: 'Hà Nội', nameEn: 'Hanoi', province: 'Hà Nội', lat: 21.0245, lng: 105.8412, facilities: [] },
  { code: 'SG', nameVi: 'Sài Gòn', nameEn: 'Saigon', province: 'TP. Hồ Chí Minh', lat: 10.782, lng: 106.6772, facilities: [] },
];

const trains: Train[] = [
  {
    code: 'SE1',
    nameVi: 'Thống Nhất SE1',
    nameEn: 'Reunification SE1',
    lineId: 'BN',
    operatingDays: 127,
    stops: [
      { stationCode: 'HN', seq: 1, dayOffset: 0, arrMin: null, depMin: 19 * 60, km: 0 },
      { stationCode: 'SG', seq: 2, dayOffset: 2, arrMin: 5 * 60, depMin: null, km: 1726 },
    ],
  },
];

const now = () => new Date('2026-12-01T18:30:00Z');

let db: Db;
let auth: ReturnType<typeof testAuth>['auth'];
let mailer: ReturnType<typeof testAuth>['mailer'];
let cookie = '';
beforeAll(async () => {
  db = await createDb('pglite:memory');
  await migrate(db);
  await seedDataset(db, { stations, trains });
  const t = testAuth(db);
  auth = t.auth;
  mailer = t.mailer;
  cookie = await signUpAndConfirm(createApp(db, { auth }), mailer, 'chat@example.com');
}, 30_000);

function appWith(steps: ScriptedStep[]): Hono {
  return createApp(db, { llm: new ScriptedLlm(steps), now, auth });
}

const post = (app: Hono, body: unknown, raw = false) =>
  app.request('/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:8081', cookie },
    body: raw ? (body as string) : JSON.stringify(body),
  });

/** Parses an SSE body into `{ event, data }` frames, data JSON-decoded. */
function parseSse(text: string): { event: string; data: unknown }[] {
  return text
    .split('\n\n')
    .filter((f) => f.trim() !== '')
    .map((frame) => {
      const lines = frame.split('\n');
      const event = lines.find((l) => l.startsWith('event:'))!.slice('event:'.length).trim();
      const data = lines.filter((l) => l.startsWith('data:')).map((l) => l.slice('data:'.length).trimStart()).join('\n');
      return { event, data: JSON.parse(data) };
    });
}

const valid = { messages: [{ role: 'user', text: 'Tàu từ Hà Nội đi Sài Gòn?' }], lang: 'vi' };
const call = (id: string, name: string, args: Record<string, unknown>): LlmEvent => ({ type: 'tool_call', id, name, args });

describe('POST /chat history truncation', () => {
  it('truncates an over-long assistant message instead of rejecting', async () => {
    const llm = new ScriptedLlm([[{ type: 'text', delta: 'ok' }]]);
    const app = createApp(db, { llm, now, auth });
    const res = await post(app, {
      messages: [
        { role: 'user', text: 'hi' },
        { role: 'assistant', text: 'a'.repeat(5000) },
        { role: 'user', text: 'again' },
      ],
      lang: 'vi',
    });
    expect(res.status).toBe(200);
    await res.text();
    const sent = llm.requests[0]!.messages[1]!;
    const text = sent.parts.map((p) => (p.type === 'text' ? p.text : '')).join('');
    expect(text.length).toBe(4000);
  });

  it('still rejects an over-long user message', async () => {
    const res = await post(appWith([]), { messages: [{ role: 'user', text: 'a'.repeat(4001) }], lang: 'vi' });
    expect(res.status).toBe(400);
  });
});

describe('POST /chat streaming', () => {
  it('streams a plain answer as text events then done', async () => {
    const res = await post(appWith([[{ type: 'text', delta: 'Xin ' }, { type: 'text', delta: 'chào!' }]]), valid);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^text\/event-stream/);
    expect(parseSse(await res.text())).toEqual([
      { event: 'text', data: { delta: 'Xin ' } },
      { event: 'text', data: { delta: 'chào!' } },
      { event: 'done', data: {} },
    ]);
  });

  it('streams one tool round', async () => {
    const res = await post(
      appWith([
        [call('c1', 'search_trains', { from: 'HN', to: 'SG' })],
        [{ type: 'text', delta: 'Có tàu SE1.' }],
      ]),
      valid,
    );
    expect(parseSse(await res.text())).toEqual([
      { event: 'tool', data: { name: 'search_trains', phase: 'start' } },
      { event: 'tool', data: { name: 'search_trains', phase: 'end' } },
      { event: 'text', data: { delta: 'Có tàu SE1.' } },
      { event: 'done', data: {} },
    ]);
  });

  it('streams an error event and no done on an LlmError', async () => {
    const res = await post(appWith([new LlmError('RATE_LIMITED', 'quota')]), valid);
    expect(res.status).toBe(200);
    expect(parseSse(await res.text())).toEqual([{ event: 'error', data: { code: 'RATE_LIMITED' } }]);
  });

  it('defaults lang to vi when omitted', async () => {
    const llm = new ScriptedLlm([[{ type: 'text', delta: 'ok' }]]);
    const res = await post(createApp(db, { llm, now, auth }), { messages: valid.messages });
    await res.text();
    expect(llm.requests[0]!.system).toMatch(/Vietnamese/);
  });

  it('sends CORS headers on the SSE response', async () => {
    const res = await post(appWith([[{ type: 'text', delta: 'x' }]]), valid);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:8081'); // an allowlisted web origin is echoed
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    await res.text();
  });

  it('answers any other origin with *', async () => {
    const res = await createApp(db, { auth }).request('/health', { headers: { origin: 'https://example.org' } });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });
});

describe('POST /chat errors', () => {
  it('503 ASSISTANT_UNAVAILABLE without an llm, before parsing the body', async () => {
    for (const app of [createApp(db, { auth }), createApp(db, { llm: null, auth })]) {
      const res = await post(app, 'not json', true);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: { code: 'ASSISTANT_UNAVAILABLE', message: expect.any(String) } });
    }
  });

  const bad: [string, unknown, boolean?][] = [
    ['empty messages', { messages: [], lang: 'vi' }],
    ['last message is assistant', { messages: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }], lang: 'vi' }],
    ['bad lang', { ...valid, lang: 'fr' }],
    ['invalid JSON', '{nope', true],
    [
      '25 messages',
      { messages: Array.from({ length: 25 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', text: 'x' })), lang: 'vi' },
    ],
    ['blank text', { messages: [{ role: 'user', text: '   ' }], lang: 'vi' }],
    ['text over 4000 chars', { messages: [{ role: 'user', text: 'a'.repeat(4001) }], lang: 'vi' }],
    ['bad role', { messages: [{ role: 'system', text: 'a' }], lang: 'vi' }],
  ];
  it.each(bad)('400 INVALID_BODY: %s', async (_name, body, raw) => {
    const llm = new ScriptedLlm([]);
    const res = await post(createApp(db, { llm, now, auth }), body, raw);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: 'INVALID_BODY', message: expect.any(String) } });
    expect(llm.requests).toHaveLength(0);
  });

  it('accepts exactly 24 messages', async () => {
    const messages = Array.from({ length: 24 }, (_, i) => ({ role: i % 2 === 0 ? 'assistant' : 'user', text: 'x' }));
    const res = await post(appWith([[{ type: 'text', delta: 'ok' }]]), { messages, lang: 'en' });
    expect(res.status).toBe(200);
    await res.text();
  });
});
