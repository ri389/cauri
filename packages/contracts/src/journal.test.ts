import { describe, expect, it } from 'vitest';
import type { AuditEventDto } from './audit.js';
import { formatFcfa } from './fr.js';
import { describeEvent, type JournalLine } from './journal.js';

const flat = (line: JournalLine) => line.sentence.map((run) => run.text).join('');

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
