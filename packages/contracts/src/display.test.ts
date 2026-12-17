import { parseCalendarDate } from '@cauri/domain';
import { describe, expect, it } from 'vitest';
import {
  contributionBadge,
  daysUntil,
  dueIn,
  dueTone,
  fieldMessageFr,
  firstName,
  initials,
  percent,
  plural,
  selectDues,
  tontineBadge,
  urgencyBadge,
} from './display.js';

describe('format', () => {
  const now = new Date('2026-12-12T09:00:00Z');

  it('computes due distances in Benin time', () => {
    expect(daysUntil(parseCalendarDate('2026-12-15'), now)).toBe(3);
    expect(dueIn(parseCalendarDate('2026-12-10'), now)).toBe('en retard de 2 jours');
    // 23:30 UTC is already the next day in Benin.
    expect(daysUntil(parseCalendarDate('2026-12-13'), new Date('2026-12-12T23:30:00Z'))).toBe(0);
  });

  it('abbreviates names', () => {
    expect(initials('Rachidatou Sanni')).toBe('RS');
    expect(initials('Akossiwa Ayélé Agbodjan')).toBe('AA');
    expect(initials('bio')).toBe('BI');
    expect(initials('  ')).toBe('');
    expect(firstName(' Fifamè Zinsou')).toBe('Fifamè');
  });

  it('maps statuses to tones and labels', () => {
    expect(contributionBadge('DECLARED')).toEqual({ tone: 'wait', label: 'En attente' });
    expect(urgencyBadge('OVERDUE')).toEqual({ tone: 'late', label: 'En retard' });
    expect(tontineBadge('ACTIVE')).toEqual({ tone: 'ok', label: 'En cours' });
    expect(dueTone(-1, true)).toBe('late');
    expect(dueTone(2, false)).toBe('wait');
    expect(dueTone(9, false)).toBe('todo');
  });

  it('counts and shares', () => {
    expect(plural(1, 'membre')).toBe('1 membre');
    expect(plural(6, 'membre')).toBe('6 membres');
    expect(percent(50_000, 150_000)).toBe(33);
    expect(percent(5, 0)).toBe(0);
    expect(percent(9, 3)).toBe(100);
  });
});

describe('selectDues', () => {
  const due = (
    tontineId: string,
    roundNumber: number,
    displayStatus: 'PENDING' | 'LATE' | 'DECLARED' | 'CONFIRMED',
  ) => ({
    contributionId: `${tontineId}-${String(roundNumber)}`,
    tontineId,
    tontineName: `Tontine ${tontineId}`,
    roundId: `r${String(roundNumber)}`,
    roundNumber,
    dueDate: parseCalendarDate(`2027-0${String(roundNumber)}-05`),
    amountDue: 10_000,
    displayStatus,
    urgency: 'UPCOMING' as const,
  });

  it('keeps only the next round to pay of each tontine, and counts the others', () => {
    const { shown, later } = selectDues([
      due('a', 3, 'PENDING'),
      due('a', 2, 'PENDING'),
      due('b', 2, 'PENDING'),
      due('a', 4, 'PENDING'),
    ]);
    expect(shown.map((d) => d.contributionId)).toEqual(['a-2', 'b-2']);
    expect(later).toEqual([{ tontineId: 'a', tontineName: 'Tontine a', count: 2 }]);
  });

  it('always shows late and declared payments, and skips confirmed ones', () => {
    const { shown, later } = selectDues([
      due('a', 1, 'LATE'),
      due('a', 2, 'DECLARED'),
      due('a', 3, 'PENDING'),
      due('a', 4, 'CONFIRMED'),
      due('a', 5, 'PENDING'),
    ]);
    expect(shown.map((d) => d.roundNumber)).toEqual([1, 2, 3]);
    expect(later).toEqual([{ tontineId: 'a', tontineName: 'Tontine a', count: 1 }]);
  });
});

describe('fieldMessageFr', () => {
  it('explains each field in French, with a fallback', () => {
    expect(fieldMessageFr('email')).toMatch(/adresse e-mail valide/);
    expect(fieldMessageFr('inconnu')).toBe('Valeur invalide.');
  });
});
