import { describe, expect, it } from 'vitest';
import { chatOwnerChanged } from '../src/lib/chat-reset';

describe('chatOwnerChanged', () => {
  it('signing out resets', () => expect(chatOwnerChanged('u1', 'signed-out', null)).toBe(true));
  it('another user signed in straight away resets', () => expect(chatOwnerChanged('u1', 'signed-in', 'u2')).toBe(true));
  it('the same user keeps the chat', () => expect(chatOwnerChanged('u1', 'signed-in', 'u1')).toBe(false));
  it('first sign-in keeps the chat', () => expect(chatOwnerChanged(null, 'signed-in', 'u1')).toBe(false));
  it('loading keeps the chat', () => expect(chatOwnerChanged('u1', 'loading', null)).toBe(false));
});
