import { describe, expect, it } from 'vitest';
import { clearStoredSession, storagePrefixFor } from '../src/lib/auth-storage';

describe('auth-storage', () => {
  it('each server has its own prefix', () => {
    const a = storagePrefixFor('http://192.168.1.5:3000');
    const b = storagePrefixFor('http://192.168.1.6:3000');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^vr_[0-9a-f]{8}$/);
  });
  it('the same server, spelled loosely, has the same prefix', () => {
    expect(storagePrefixFor('http://Host:3000/')).toBe(storagePrefixFor('http://host:3000'));
  });
  it('a new address never sees the old cookie or session', () => {
    const store = new Map<string, string>();
    const old = storagePrefixFor('http://old:3000');
    store.set(`${old}_cookie`, '{"vr.session_token":{"value":"secret"}}');
    store.set(`${old}_session_data`, '{"user":{"id":"u1"}}');
    const next = storagePrefixFor('http://new:3000');
    expect(store.get(`${next}_cookie`)).toBeUndefined();
    expect(store.get(`${next}_session_data`)).toBeUndefined();
  });
  it('clearing empties both keys of that server only', () => {
    const store = new Map<string, string>();
    const set = { setItem: (k: string, v: string) => void store.set(k, v) };
    const other = storagePrefixFor('http://other:3000');
    store.set(`${other}_cookie`, 'keep');
    store.set(`${storagePrefixFor('http://old:3000')}_cookie`, 'x');
    clearStoredSession(set, 'http://old:3000');
    expect(store.get(`${storagePrefixFor('http://old:3000')}_cookie`)).toBe('{}');
    expect(store.get(`${storagePrefixFor('http://old:3000')}_session_data`)).toBe('{}');
    expect(store.get(`${other}_cookie`)).toBe('keep');
  });
});
