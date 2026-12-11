import { describe, expect, it } from 'vitest';
import { cn } from '../src/lib/utils';

// The kit relies on these merges: the type scale uses Tailwind's standard size keys, so a size
// and a token colour live side by side, and a later class of the same kind wins.
describe('cn', () => {
  it('keeps a token colour together with a type size', () => {
    expect(cn('text-ink', 'text-2xl')).toBe('text-ink text-2xl');
    expect(cn('text-4xl', 'text-ink-2')).toBe('text-4xl text-ink-2');
  });
  it('a later size replaces the earlier size and keeps the colour', () => {
    expect(cn('text-base text-ink', 'text-lg')).toBe('text-ink text-lg');
  });
  it('a later token colour replaces the earlier colour', () => {
    expect(cn('text-ink-2', 'text-go')).toBe('text-go');
    expect(cn('text-ink', 'text-on-go')).toBe('text-on-go');
    expect(cn('bg-surface', 'bg-surface-2')).toBe('bg-surface-2');
    expect(cn('bg-go', 'bg-go-soft')).toBe('bg-go-soft');
  });
  it('a later weight family replaces the earlier one', () => {
    expect(cn('font-semibold', 'font-bold')).toBe('font-bold');
  });
  it('a weight family replaces font-sans, in either order', () => {
    expect(cn('font-sans text-base', 'font-medium')).toBe('text-base font-medium');
    expect(cn('font-medium', 'font-sans')).toBe('font-sans');
    expect(cn('font-sans', 'font-extrabold')).toBe('font-extrabold');
  });
  it('the custom radii replace other radii', () => {
    expect(cn('rounded-control', 'rounded-full')).toBe('rounded-full');
    expect(cn('rounded-full', 'rounded-card')).toBe('rounded-card');
    expect(cn('rounded-sheet', 'rounded-control')).toBe('rounded-control');
  });
  it('border-hairline counts as a colour, so the kit keeps hairline widths in style', () => {
    expect(cn('border-hairline', 'border-go')).toBe('border-go');
  });
  it('variant classes merge per variant', () => {
    expect(cn('web:hover:bg-surface-2', 'web:hover:bg-hairline')).toBe('web:hover:bg-hairline');
    expect(cn('active:opacity-80', 'active:opacity-60')).toBe('active:opacity-60');
  });
  it('drops falsy inputs', () => {
    expect(cn('px-4', false, null, undefined, '', 'py-3')).toBe('px-4 py-3');
  });
});
