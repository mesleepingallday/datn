/** Runs the real hook in React with real queries. Stand-ins: the server and the page's link. */
import type { Train } from '@vr/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
// @ts-expect-error: react-dom comes without types
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import trainsJson from '../../../data/curated/trains.json';
import { useRunToBoard } from '../src/hooks/useRunToBoard';

const app = vi.hoisted(() => {
  // Just enough of a DOM for react-dom: the component shows nothing.
  const noop = () => {};
  const element = { addEventListener: noop, removeEventListener: noop };
  const document: Record<string, unknown> = { ...element, nodeType: 9, activeElement: null };
  const window = { ...element, document, HTMLIFrameElement: class {} };
  document.defaultView = window;
  Object.assign(globalThis, { window, IS_REACT_ACT_ENVIRONMENT: true });
  return {
    container: { ...element, nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: document, textContent: '' },
    navigation: { setParams: vi.fn() },
    api: { train: vi.fn(), trainRuns: vi.fn() },
  };
});
vi.mock('expo-router', () => ({ useNavigation: () => app.navigation }));
// 14:36 on 25/12 in Vietnam. SE1 is due at Đà Nẵng at 13:29.
const serverNow = () => new Date('2026-12-25T14:36:00+07:00');
vi.mock('../src/state/live', () => ({ useLiveStatus: () => ({ serverNow }) }));
vi.mock('../src/state/settings', () => ({ useSettings: () => ({ apiUrl: 'http://api' }) }));
vi.mock('../src/lib/api', () => ({ createApi: () => app.api }));

const runs = (delayMin: number) => ({ runs: [{ serviceDate: '2026-12-24', delayMin }] });

async function open(answer: () => Promise<unknown>) {
  app.navigation.setParams.mockClear();
  const client = new QueryClient({ defaultOptions: { queries: { networkMode: 'always', retry: false } } });
  const se1 = (trainsJson as Train[]).find((x) => x.code === 'SE1')!;
  client.setQueryData(['http://api', 'train', 'SE1'], se1);
  // From a visit some minutes ago, when the train was only 10 minutes late.
  client.setQueryData(['http://api', 'train-runs', 'SE1'], runs(10));
  app.api.train.mockResolvedValue(se1);
  let release = () => {};
  app.api.trainRuns.mockImplementation(async () => {
    await new Promise<void>((done) => (release = done));
    return answer();
  });
  const seen: boolean[] = [];
  const Page = () => {
    seen.push(useRunToBoard('SE1', 'DNA', undefined));
    return null;
  };
  const root = createRoot(app.container);
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(Page))));
  expect(seen.at(-1)).toBe(true);
  expect(app.navigation.setParams).not.toHaveBeenCalled();
  await act(async () => {
    release();
    await new Promise((done) => setTimeout(done, 20));
  });
  const chosen = app.navigation.setParams.mock.calls.map(([p]) => p.service);
  act(() => root.unmount());
  client.clear();
  return chosen;
}

it('waits for the delay of now, not that of an earlier visit', async () => {
  expect(await open(async () => runs(68))).toEqual(['2026-12-24']);
});

it('does with what it has when asking fails', async () => {
  expect(await open(() => Promise.reject(new Error('offline')))).toEqual(['2026-12-25']);
});
