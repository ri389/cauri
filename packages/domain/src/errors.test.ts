import { describe, expect, it } from 'vitest';
import { DomainError, isDomainError } from './errors.js';

describe('DomainError', () => {
  it('carries a stable code and optional details', () => {
    const error = new DomainError('INVALID_AMOUNT', 'Bad amount', { amount: 1 });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('DomainError');
    expect(error.code).toBe('INVALID_AMOUNT');
    expect(error.details).toEqual({ amount: 1 });
  });

  it('is recognised by isDomainError', () => {
    expect(isDomainError(new DomainError('FORBIDDEN', 'No'))).toBe(true);
    expect(isDomainError(new Error('No'))).toBe(false);
    expect(isDomainError('FORBIDDEN')).toBe(false);
  });
});
