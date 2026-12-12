import { describe, expect, it } from 'vitest';
import { formatPhone, normalizePhone } from './phone.js';

describe('normalizePhone', () => {
  it.each([
    ['0197000000', '+2290197000000'],
    ['01 97 00 00 00', '+2290197000000'],
    ['01.97.00.00.00', '+2290197000000'],
    ['+229 01 97 00 00 00', '+2290197000000'],
    ['00229 0197000000', '+2290197000000'],
    ['  0161123456 ', '+2290161123456'],
  ])('normalizes the Benin number %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each([
    ['97000000', '+2290197000000'],
    ['97 00 00 00', '+2290197000000'],
    ['+229 97 00 00 00', '+2290197000000'],
    ['0022997000000', '+2290197000000'],
  ])('upgrades the old 8-digit Benin number %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it('accepts international numbers (diaspora)', () => {
    expect(normalizePhone('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('+228 90 12 34 56')).toBe('+22890123456');
  });

  it('does not guess a Benin prefix for another default country', () => {
    expect(normalizePhone('97000000', 'FR')).toBeNull();
  });

  it.each(['', '   ', 'abc', '123', '+229 12', '0197'])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('formatPhone', () => {
  it('formats E.164 numbers for display', () => {
    expect(formatPhone('+2290197000000')).toBe('+229 01 97 00 00 00');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatPhone('n/a')).toBe('n/a');
  });
});
