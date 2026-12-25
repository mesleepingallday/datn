import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { isLiveKey, liveAtKey } from '../src/lib/live-keys';

const url = 'http://api';

describe('isLiveKey', () => {
  it('has a chosen moment asked again with the rest of the live data when something is announced', async () => {
    const qc = new QueryClient();
    const chosen = liveAtKey(url, 'hai-van-1', new Date('2026-12-24T07:00:00Z'));
    for (const key of [chosen, [url, 'live'], [url, 'incidents', true], [url, 'network'], ['http://other', 'live']]) qc.setQueryData(key, {});
    await qc.invalidateQueries({ predicate: (q) => isLiveKey(url, q.queryKey) });
    const old = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated;
    expect([chosen, [url, 'live'], [url, 'incidents', true]].map(old)).toEqual([true, true, true]);
    expect([[url, 'network'], ['http://other', 'live']].map(old)).toEqual([false, false]);
    qc.clear();
  });
});

describe('liveAtKey', () => {
  it('is another one for another moment and for a clock set anew', () => {
    const at = new Date('2026-12-24T07:00:00Z');
    expect(liveAtKey(url, 'a', at)).toEqual(liveAtKey(url, 'a', new Date(at)));
    expect(liveAtKey(url, 'b', at)).not.toEqual(liveAtKey(url, 'a', at));
    expect(liveAtKey(url, 'a', null)).not.toEqual(liveAtKey(url, 'a', at));
  });
});
