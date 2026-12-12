import { DomainError } from './errors.js';

export const MEMBERSHIP_ROLES = ['ORGANIZER', 'MEMBER'] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

/** The current user, seen as an active member of the tontine. */
export interface Actor {
  membershipId: string;
  role: MembershipRole;
}

export const TONTINE_ACTIONS = [
  'tontine.view',
  'tontine.update',
  'tontine.cancel',
  'tontine.lockMembers',
  'tontine.start',
  'tontine.leave',
  'members.remove',
  'invitations.manage',
  'payoutOrder.set',
  'contribution.declare',
  'declaration.review',
  'payment.record',
  'payout.record',
  'audit.view',
] as const;
export type TontineAction = (typeof TONTINE_ACTIONS)[number];

const EVERY_MEMBER: readonly TontineAction[] = ['tontine.view', 'audit.view'];
const ORGANIZER_ONLY: readonly TontineAction[] = [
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

export interface PermissionContext {
  /** Membership owning the targeted resource (e.g. the contribution). */
  ownerMembershipId?: string;
}

/**
 * Single source of truth for who may do what. The API calls it on every
 * request; clients may call it only to hide buttons, never to enforce rules.
 */
export function can(
  actor: Actor | null,
  action: TontineAction,
  context: PermissionContext = {},
): boolean {
  if (actor === null) return false;
  if (EVERY_MEMBER.includes(action)) return true;
  if (ORGANIZER_ONLY.includes(action)) return actor.role === 'ORGANIZER';
  switch (action) {
    case 'contribution.declare':
      // Everyone declares their own payment, the organizer included.
      return context.ownerMembershipId === actor.membershipId;
    case 'tontine.leave':
      // The organizer cannot leave: they cancel the tontine instead.
      return actor.role === 'MEMBER';
    /* v8 ignore next 2 -- every action is listed above */
    default:
      return false;
  }
}

export function assertCan(
  actor: Actor | null,
  action: TontineAction,
  context: PermissionContext = {},
): void {
  if (!can(actor, action, context)) {
    throw new DomainError('FORBIDDEN', `Not allowed to perform ${action}`, { action });
  }
}
