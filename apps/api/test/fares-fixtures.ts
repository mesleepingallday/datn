import { readFileSync } from 'node:fs';
import type { FetchText } from '../src/ingest/http';

export const fixture = (name: string): string => readFileSync(new URL(`./fixtures/fares/${name}.json`, import.meta.url), 'utf8');

/** A source that answers from saved text and records what was asked. */
export function fakeFetch(answer: (url: URL) => string | Promise<string>): FetchText & { calls: { url: URL; hosts: readonly string[] }[] } {
  const calls: { url: URL; hosts: readonly string[] }[] = [];
  const fetchText: FetchText = async (url, hosts) => {
    calls.push({ url: new URL(url), hosts });
    return answer(new URL(url));
  };
  return Object.assign(fetchText, { calls });
}
