import { describe, expect, it } from 'vitest';
import { required } from './required';

describe('required', () => {
  it('returns a value that is present, falsy ones included', () => {
    expect(required('a', 'letter')).toBe('a');
    expect(required(0, 'count')).toBe(0);
    expect(required('', 'text')).toBe('');
  });

  it('fails loudly, naming what was missing, instead of passing undefined along', () => {
    expect(() => {
      required(undefined, 'resolved month');
    }).toThrow('Missing resolved month');
    expect(() => required(null, 'nonce')).toThrow('Missing nonce');
  });
});
