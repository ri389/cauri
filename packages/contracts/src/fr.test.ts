import { parseCalendarDate } from '@cauri/domain';
import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES, errorMessageFr, errorMessagesFr } from './errors.js';
import {
  formatDateFr,
  formatDateShortFr,
  formatDueInFr,
  formatFcfa,
  formatInstantFr,
  frequencyLabelFr,
  frequencyPhraseFr,
  frequencyUnitLabelFr,
} from './fr.js';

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
    [-1, 'en retard d’1 jour'],
    [3, 'dans 3 jours'],
    [-4, 'en retard de 4 jours'],
  ])('describes %d days', (days, expected) => {
    expect(formatDueInFr(days)).toBe(expected);
  });
});

describe('short dates and instants', () => {
  it('abbreviates months', () => {
    expect(formatDateShortFr(parseCalendarDate('2027-01-07'))).toBe('7 janv. 2027');
    expect(formatDateShortFr(parseCalendarDate('2026-12-09'))).toBe('9 déc. 2026');
  });

  it('shows instants in Benin time (UTC+1)', () => {
    expect(formatInstantFr('2027-01-04T09:12:00.000Z')).toBe('4 janv. 2027 · 10:12');
    expect(formatInstantFr('2026-12-31T23:30:00.000Z')).toBe('1 janv. 2027 · 00:30');
  });
});

describe('frequency labels', () => {
  it('names the usual frequencies and spells out the others', () => {
    expect(frequencyLabelFr({ unit: 'DAY', interval: 1 })).toBe('Quotidienne');
    expect(frequencyLabelFr({ unit: 'WEEK', interval: 1 })).toBe('Hebdomadaire');
    expect(frequencyLabelFr({ unit: 'MONTH', interval: 1 })).toBe('Mensuelle');
    expect(frequencyLabelFr({ unit: 'DAY', interval: 5 })).toBe('Tous les 5 jours');
    expect(frequencyLabelFr({ unit: 'WEEK', interval: 2 })).toBe('Toutes les 2 semaines');
    expect(frequencyLabelFr({ unit: 'MONTH', interval: 3 })).toBe('Tous les 3 mois');
  });

  it('phrases the frequency for a sentence', () => {
    expect(frequencyPhraseFr({ unit: 'DAY', interval: 1 })).toBe('chaque jour');
    expect(frequencyPhraseFr({ unit: 'WEEK', interval: 1 })).toBe('chaque semaine');
    expect(frequencyPhraseFr({ unit: 'MONTH', interval: 1 })).toBe('chaque mois');
    expect(frequencyPhraseFr({ unit: 'DAY', interval: 5 })).toBe('tous les 5 jours');
    expect(frequencyPhraseFr({ unit: 'WEEK', interval: 2 })).toBe('toutes les 2 semaines');
    expect(frequencyPhraseFr({ unit: 'MONTH', interval: 3 })).toBe('tous les 3 mois');
  });

  it('agrees the unit with the number', () => {
    expect(frequencyUnitLabelFr('DAY', 1)).toBe('jour');
    expect(frequencyUnitLabelFr('WEEK', 3)).toBe('semaines');
    expect(frequencyUnitLabelFr('MONTH', 2)).toBe('mois');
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
