import { formatFcfa, type AuditEventDto } from '@cauri/contracts';
import { describe, expect, it } from 'vitest';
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
