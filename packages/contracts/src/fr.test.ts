import { parseCalendarDate } from '@cauri/domain';
import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES, errorMessageFr, errorMessagesFr } from './errors.js';
import { formatDateFr, formatDueInFr, formatFcfa } from './fr.js';

const NBSP = ' ';

describe('formatFcfa', () => {
  it.each([
    [0, '0 FCFA'],
    [500, '500 FCFA'],
    [10_000, '10 000 FCFA'],
    [1_250_000, '1 250 000 FCFA'],
    [-25_000, '-25 000 FCFA'],
  ])('formats %d', (amount, expected) => {
    expect(formatFcfa(amount)).toBe(expected.replaceAll(' ', NBSP));
  });
});

describe('formatDateFr', () => {
  it('formats calendar dates in French', () => {
    expect(formatDateFr(parseCalendarDate('2027-01-05'))).toBe('5 janvier 2027');
    expect(formatDateFr(parseCalendarDate('2027-08-01'))).toBe('1er août 2027');
    expect(formatDateFr(parseCalendarDate('2027-01-05'), { weekday: true })).toBe(
      'mardi 5 janvier 2027',
    );
  });
});

describe('formatDueInFr', () => {
  it.each([
    [0, 'aujourd’hui'],
    [1, 'demain'],
    [-1, 'hier'],
    [3, 'dans 3 jours'],
    [-4, 'il y a 4 jours'],
  ])('describes %d days', (days, expected) => {
    expect(formatDueInFr(days)).toBe(expected);
  });
});

describe('error messages', () => {
  it('has a French message for every API error code', () => {
    for (const code of API_ERROR_CODES) {
      expect(errorMessagesFr[code]).toMatch(/\S/);
    }
  });

  it('falls back to a generic message for unknown codes', () => {
    expect(errorMessageFr('SOMETHING_NEW')).toBe(errorMessagesFr.INTERNAL_ERROR);
    expect(errorMessageFr('FORBIDDEN')).toBe(errorMessagesFr.FORBIDDEN);
  });
});
