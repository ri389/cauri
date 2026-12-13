import type { Draw, Invitation, Member, Tontine as TontineDto } from '@cauri/contracts';
import type { Actor, DrawParticipant, Frequency } from '@cauri/domain';
import type { Prisma } from '../../generated/prisma/client.js';
import { toCalendarDate, toIso } from '../../lib/dates.js';

export const tontineInclude = {
  organizer: { select: { id: true, displayName: true } },
  _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
} satisfies Prisma.TontineInclude;

export type TontineRow = Prisma.TontineGetPayload<{ include: typeof tontineInclude }>;

/** The frequency is stored as two columns. */
export function toFrequency(row: {
  frequencyUnit: Frequency['unit'];
  frequencyInterval: number;
}): Frequency {
  return { unit: row.frequencyUnit, interval: row.frequencyInterval };
}

export function frequencyColumns(frequency: Frequency): {
  frequencyUnit: Frequency['unit'];
  frequencyInterval: number;
} {
  return { frequencyUnit: frequency.unit, frequencyInterval: frequency.interval };
}

export function toTontineDto(row: TontineRow, actor: Actor): TontineDto {
  const memberCount = row._count.memberships;
  return {
    id: row.id,
    name: row.name,
    contributionAmount: row.contributionAmount,
    frequency: toFrequency(row),
    startDate: toCalendarDate(row.startDate),
    payoutOrderMode: row.payoutOrderMode,
    gracePeriodDays: row.gracePeriodDays,
    status: row.status,
    memberCount,
    potAmount: row.contributionAmount * memberCount,
    organizer: { userId: row.organizer.id, displayName: row.organizer.displayName },
    myMembership: { membershipId: actor.membershipId, role: actor.role },
    createdAt: row.createdAt.toISOString(),
    startedAt: toIso(row.startedAt),
    completedAt: toIso(row.completedAt),
    cancelledAt: toIso(row.cancelledAt),
  };
}

export const memberInclude = {
  user: { select: { id: true, displayName: true, phone: true, avatarUpdatedAt: true } },
} satisfies Prisma.MembershipInclude;

export type MemberRow = Prisma.MembershipGetPayload<{ include: typeof memberInclude }>;

export function toMemberDto(row: MemberRow, standing: Member['standing'] = null): Member {
  return {
    membershipId: row.id,
    userId: row.user.id,
    displayName: row.user.displayName,
    phone: row.user.phone,
    avatarUpdatedAt: row.user.avatarUpdatedAt?.toISOString() ?? null,
    role: row.role,
    payoutPosition: row.payoutPosition,
    joinedAt: row.joinedAt.toISOString(),
    standing,
  };
}

/** Members in payout order once it is known, otherwise by join date. */
export function sortMembers<T extends { payoutPosition: number | null; joinedAt: Date }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort(
    (a, b) =>
      (a.payoutPosition ?? Number.MAX_SAFE_INTEGER) -
        (b.payoutPosition ?? Number.MAX_SAFE_INTEGER) ||
      a.joinedAt.getTime() - b.joinedAt.getTime(),
  );
}

export function toInvitationDto(row: {
  id: string;
  code: string;
  createdAt: Date;
  expiresAt: Date | null;
}): Invitation {
  return {
    id: row.id,
    code: row.code,
    createdAt: row.createdAt.toISOString(),
    expiresAt: toIso(row.expiresAt),
  };
}

export function toDrawDto(row: Prisma.PayoutDrawGetPayload<object>): Draw {
  const revealed = row.revealedAt !== null;
  return {
    algorithm: row.algorithm,
    participants: row.participants as unknown as DrawParticipant[],
    participantsHash: row.participantsHash,
    seedCommitment: row.seedCommitment,
    committedAt: row.committedAt.toISOString(),
    // The seed stays secret until the draw is revealed at start.
    seed: revealed ? row.seed : null,
    revealedAt: toIso(row.revealedAt),
    resultOrder: revealed ? (row.resultOrder as string[] | null) : null,
  };
}
