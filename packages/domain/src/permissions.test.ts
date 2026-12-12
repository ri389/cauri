import { describe, expect, it } from 'vitest';
import { DomainError } from './errors.js';
import { assertCan, can, TONTINE_ACTIONS, type Actor, type TontineAction } from './permissions.js';

const organizer: Actor = { membershipId: 'm-org', role: 'ORGANIZER' };
const member: Actor = { membershipId: 'm-1', role: 'MEMBER' };

const organizerOnly: TontineAction[] = [
  'tontine.update',
  'tontine.cancel',
  'tontine.lockMembers',
  'tontine.start',
  'members.remove',
  'invitations.manage',
  'payoutOrder.set',
  'declaration.review',
  'payment.record',
  'payout.record',
];

describe('permissions', () => {
  it('denies everything to non-members', () => {
    for (const action of TONTINE_ACTIONS) {
      expect(can(null, action, { ownerMembershipId: 'm-1' })).toBe(false);
    }
  });

  it('lets every member view the tontine and its audit log', () => {
    for (const actor of [organizer, member]) {
      expect(can(actor, 'tontine.view')).toBe(true);
      expect(can(actor, 'audit.view')).toBe(true);
    }
  });

  it.each(organizerOnly)('reserves %s to the organizer', (action) => {
    expect(can(organizer, action)).toBe(true);
    expect(can(member, action)).toBe(false);
  });

  it('lets anyone declare only their own contribution', () => {
    expect(can(member, 'contribution.declare', { ownerMembershipId: 'm-1' })).toBe(true);
    expect(can(member, 'contribution.declare', { ownerMembershipId: 'm-2' })).toBe(false);
    expect(can(member, 'contribution.declare')).toBe(false);
    expect(can(organizer, 'contribution.declare', { ownerMembershipId: 'm-org' })).toBe(true);
    expect(can(organizer, 'contribution.declare', { ownerMembershipId: 'm-1' })).toBe(false);
  });

  it('lets members leave, but not the organizer', () => {
    expect(can(member, 'tontine.leave')).toBe(true);
    expect(can(organizer, 'tontine.leave')).toBe(false);
  });

  it('throws FORBIDDEN from assertCan', () => {
    expect(() => {
      assertCan(organizer, 'tontine.start');
    }).not.toThrow();
    try {
      assertCan(member, 'declaration.review');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('FORBIDDEN');
    }
  });
});
