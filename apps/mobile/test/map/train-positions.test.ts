/** Runs the real hook in React; the server's clock is a stand-in. */
import type { LiveSnapshotDto, NetworkLineDto } from '@vr/core';
import { act, createElement } from 'react';
// @ts-expect-error: react-dom comes without types
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useTrainPositions, type TrainPositions } from '../../src/hooks/useTrainPositions';
import type { PlacedTrain } from '../../src/lib/map/positions';

const container = vi.hoisted(() => {
  // Just enough of a DOM for react-dom: the component shows nothing.
  const noop = () => {};
  const element = { addEventListener: noop, removeEventListener: noop };
  const document: Record<string, unknown> = { ...element, nodeType: 9, activeElement: null };
  const window = { ...element, document, HTMLIFrameElement: class {} };
  document.defaultView = window;
  Object.assign(globalThis, { window, IS_REACT_ACT_ENVIRONMENT: true });
  return { ...element, nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: document, textContent: '' };
});
const serverNow = () => new Date('2026-12-25T10:00:00Z');
vi.mock('../../src/state/live', () => ({ useLiveStatus: () => ({ serverNow, epoch: 'e', speed: 1 }) }));
const TRAIN = { run: { code: 'SE1' } } as unknown as PlacedTrain;
vi.mock('../../src/lib/map/positions', () => ({
  keepIfSame: (_was: unknown, next: unknown) => next,
  placeTrains: () => [TRAIN],
  readAt: () => new Date('2026-12-25T18:00:00Z'),
}));

it('shows no trains of a chosen moment as those of now, when now has not been answered yet', () => {
  const lines = new Map<string, NetworkLineDto>();
  let got: TrainPositions | undefined;
  const Probe = ({ snapshot }: { snapshot: LiveSnapshotDto | undefined }) => {
    got = useTrainPositions(snapshot, lines, { active: false, receivedMs: 0 });
    return null;
  };
  const root = createRoot(container);
  const show = (snapshot: LiveSnapshotDto | undefined) => act(() => root.render(createElement(Probe, { snapshot })));
  show({} as LiveSnapshotDto);
  expect(got).toEqual({ trains: [TRAIN], at: new Date('2026-12-25T18:00:00Z') });
  show(undefined);
  expect(got).toEqual({ trains: [], at: null });
  act(() => root.unmount());
});
