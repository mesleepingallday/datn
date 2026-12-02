import { describe, expect, it } from 'vitest';
import { createSseParser } from '../src/lib/sse';

function run(chunks: string[]) {
  const p = createSseParser();
  return chunks.flatMap((c) => p.feed(c));
}

describe('createSseParser', () => {
  it('parses a simple event', () => {
    expect(run(['event: text\ndata: {"a":1}\n\n'])).toEqual([{ event: 'text', data: '{"a":1}' }]);
  });
  it('handles lines split across chunks', () => {
    expect(run(['eve', 'nt: te', 'xt\nda', 'ta: hi\n', '\n'])).toEqual([{ event: 'text', data: 'hi' }]);
  });
  it('handles CRLF, including a split CRLF', () => {
    expect(run(['event: a\r\ndata: x\r\n\r\n'])).toEqual([{ event: 'a', data: 'x' }]);
    expect(run(['event: a\r', '\ndata: x\r', '\n\r', '\n'])).toEqual([{ event: 'a', data: 'x' }]);
  });
  it('joins multi-line data with newline', () => {
    expect(run(['data: a\ndata: b\n\n'])).toEqual([{ event: 'message', data: 'a\nb' }]);
  });
  it('ignores comments and colon-only lines', () => {
    expect(run([': hi\nevent: x\n:\ndata: 1\n\n'])).toEqual([{ event: 'x', data: '1' }]);
  });
  it('drops events without data', () => {
    expect(run(['event: x\n\n', 'data: y\n\n'])).toEqual([{ event: 'message', data: 'y' }]);
  });
  it('strips only one leading space and handles no space', () => {
    expect(run(['data:  two\n\n'])).toEqual([{ event: 'message', data: ' two' }]);
    expect(run(['data:nospace\n\n'])).toEqual([{ event: 'message', data: 'nospace' }]);
  });
  it('emits multiple events in one chunk and resets event name', () => {
    expect(run(['event: a\ndata: 1\n\ndata: 2\n\n'])).toEqual([
      { event: 'a', data: '1' },
      { event: 'message', data: '2' },
    ]);
  });
});
