import { formatFcfa, type AuditEventDto } from '@cauri/contracts';
import { parseCalendarDate } from '@cauri/domain';
import { describe, expect, it } from 'vitest';
import {
  contributionBadge,
  daysUntil,
  dueIn,
  dueTone,
  firstName,
  initials,
  percent,
  plural,
  tontineBadge,
  urgencyBadge,
} from './format';
import { selectDues } from './dues';
import { describeEvent, type JournalLine } from './journal';
import { avatarPath, isPublicPath, loginPath, safeNextPath } from './paths';
import { accessTokenExpiry, needsRefresh } from './tokens';

const flat = (line: JournalLine) => line.sentence.map((run) => run.text).join('');

function token(payload: object): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`;
}

describe('tokens', () => {
  const now = new Date('2026-12-12T09:00:00Z');

  it('reads the expiry without verifying', () => {
    expect(accessTokenExpiry(token({ exp: 1_800_000_000 }))?.toISOString()).toBe(
      '2027-01-15T08:00:00.000Z',
    );
    expect(accessTokenExpiry('not-a-token')).toBeNull();
    expect(accessTokenExpiry('a.%%%.c')).toBeNull();
    expect(accessTokenExpiry(token({ sub: 'x' }))).toBeNull();
    expect(accessTokenExpiry(token({ exp: 'soon' }))).toBeNull();
  });

  it('asks for a refresh shortly before expiry', () => {
    const inSeconds = (s: number) => token({ exp: now.getTime() / 1000 + s });
    expect(needsRefresh(undefined, now)).toBe(true);
    expect(needsRefresh(inSeconds(10), now)).toBe(true);
    expect(needsRefresh(inSeconds(600), now)).toBe(false);
    expect(needsRefresh('garbage', now)).toBe(true);
  });
});

describe('paths', () => {
  it('knows the public pages', () => {
    expect(isPublicPath('/connexion')).toBe(true);
    expect(isPublicPath('/rejoindre/abc')).toBe(true);
    expect(isPublicPath('/a-propos')).toBe(true);
    expect(isPublicPath('/mot-de-passe-oublie')).toBe(true);
    expect(isPublicPath('/rejoindre-pas')).toBe(false);
    expect(isPublicPath('/')).toBe(false);
  });

  it('only redirects to local paths', () => {
    expect(safeNextPath('/tontines/1')).toBe('/tontines/1');
    expect(safeNextPath('https://evil.example')).toBe('/');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('/connexion?x')).toBe('/');
    expect(safeNextPath(undefined)).toBe('/');
    expect(safeNextPath('')).toBe('/');
  });

  it('builds login links', () => {
    expect(loginPath()).toBe('/connexion');
    expect(loginPath('/')).toBe('/connexion');
    expect(loginPath('/rejoindre/abc')).toBe('/connexion?suivant=%2Frejoindre%2Fabc');
  });

  it('versions profile photo URLs', () => {
    expect(avatarPath('u1', null)).toBeNull();
    const first = avatarPath('u1', '2026-12-13T09:00:00.000Z');
    expect(first).toMatch(/^\/avatars\/u1\?v=[0-9a-z]+$/);
    expect(avatarPath('u1', '2026-12-13T09:00:01.000Z')).not.toBe(first);
  });
});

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

describe('journal', () => {
  const names = new Map([
    ['m-bio', 'Bio Adéchi'],
    ['m-fifa', 'Fifamè Agbo'],
  ]);
  const event = (action: AuditEventDto['action'], data: unknown): AuditEventDto => ({
    seq: 3,
    action,
    actor: { userId: 'u1', displayName: 'Rachidatou Sanni' },
    entityType: 'X',
    entityId: 'x',
    data,
    occurredAt: '2027-01-04T09:12:00.000Z',
    prevHash: '0',
    hash: '1',
  });

  it('describes payments', () => {
    expect(
      flat(
        describeEvent(
          event('CONTRIBUTION_DECLARED', { amount: 25_000, method: 'MTN_MOMO' }),
          names,
        ),
      ),
    ).toBe(`Rachidatou a déclaré ${formatFcfa(25_000)} par MTN MoMo`);
    expect(
      flat(
        describeEvent(
          event('PAYMENT_RECORDED', { amount: 25_000, method: 'CASH', membershipId: 'm-bio' }),
          names,
        ),
      ),
    ).toBe(`Rachidatou a enregistré ${formatFcfa(25_000)} en espèces pour Bio`);
    const confirmed = describeEvent(
      event('DECLARATION_CONFIRMED', { membershipId: 'm-bio' }),
      names,
    );
    expect(flat(confirmed)).toBe('Rachidatou a confirmé le paiement de Bio');
    expect(confirmed.tone).toBe('ok');
  });

  it('describes rejections, payouts and the rest', () => {
    const rejected = describeEvent(
      event('DECLARATION_REJECTED', { membershipId: 'm-fifa', reason: 'référence introuvable' }),
      names,
    );
    expect(flat(rejected)).toBe(
      'Rachidatou a rejeté la déclaration de Fifamè : référence introuvable',
    );
    expect(rejected.tone).toBe('late');
    expect(flat(describeEvent(event('DECLARATION_REJECTED', {}), names))).toBe(
      'Rachidatou a rejeté la déclaration de un membre',
    );
    expect(
      flat(
        describeEvent(
          event('PAYOUT_RECORDED', {
            amount: 150_000,
            beneficiaryMembershipId: 'm-bio',
            roundNumber: 2,
          }),
          names,
        ),
      ),
    ).toBe(`Rachidatou a versé ${formatFcfa(150_000)} à Bio (tour 2)`);
    expect(flat(describeEvent(event('PAYOUT_RECORDED', null), names))).toBe(
      'Rachidatou a versé à un membre',
    );
    expect(flat(describeEvent(event('CONTRIBUTION_DECLARED', { method: 'BITCOIN' }), names))).toBe(
      'Rachidatou a déclaré',
    );
    expect(flat(describeEvent(event('MEMBER_JOINED', {}), names))).toBe(
      'Rachidatou a rejoint la tontine',
    );
    expect(flat(describeEvent(event('MEMBER_LEFT', {}), names))).toBe(
      'Rachidatou a quitté la tontine',
    );
    expect(flat(describeEvent(event('DRAW_REVEALED', {}), names))).toBe(
      'Tirage au sort effectué et vérifiable',
    );
    expect(flat(describeEvent(event('TONTINE_STARTED', []), names))).toBe(
      'Tontine démarrée par Rachidatou',
    );
    expect(flat(describeEvent({ ...event('TONTINE_STARTED', {}), actor: null }, names))).toBe(
      'Tontine démarrée par Cauri',
    );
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
