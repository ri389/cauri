import { describe, expect, it } from 'vitest';
import { ApiError, notFound, unauthenticated } from './api-error.js';

describe('ApiError factories', () => {
  it('builds a 404', () => {
    const error = notFound('Tontine');
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND', message: 'Tontine not found' });
    expect(notFound().message).toBe('Resource not found');
  });

  it('builds a 401', () => {
    expect(unauthenticated()).toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(unauthenticated('Token missing').message).toBe('Token missing');
  });
});
