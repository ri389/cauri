import type {
  Contribution as ContributionDto,
  Declaration as DeclarationDto,
  Payout as PayoutDto,
} from '@cauri/contracts';
import { displayStatus, type CalendarDate } from '@cauri/domain';
import type { Prisma } from '../../generated/prisma/client.js';
import { toCalendarDate, toIso } from '../../lib/dates.js';

const userSummary = { select: { id: true, displayName: true } } as const;

export const declarationInclude = {
  declaredBy: userSummary,
  reviewedBy: userSummary,
} satisfies Prisma.PaymentDeclarationInclude;

type DeclarationRow = Prisma.PaymentDeclarationGetPayload<{ include: typeof declarationInclude }>;

export const contributionInclude = {
  round: { select: { number: true, dueDate: true } },
  membership: { select: { id: true, user: { select: { displayName: true } } } },
  declarations: { include: declarationInclude, orderBy: [{ declaredAt: 'desc' }, { id: 'desc' }] },
} satisfies Prisma.ContributionInclude;

export type ContributionRow = Prisma.ContributionGetPayload<{
  include: typeof contributionInclude;
}>;

const toUserSummary = (user: { id: string; displayName: string }) => ({
  userId: user.id,
  displayName: user.displayName,
});

export function toDeclarationDto(row: DeclarationRow): DeclarationDto {
  return {
    id: row.id,
    contributionId: row.contributionId,
    method: row.method,
    reference: row.reference,
    amount: row.amount,
    status: row.status,
    declaredAt: row.declaredAt.toISOString(),
    declaredBy: toUserSummary(row.declaredBy),
    declaredLate: row.declaredLate,
    reviewedAt: toIso(row.reviewedAt),
    reviewedBy: row.reviewedBy ? toUserSummary(row.reviewedBy) : null,
    rejectionReason: row.rejectionReason,
  };
}

export function toContributionDto(
  row: ContributionRow,
  gracePeriodDays: number,
  today: CalendarDate,
): ContributionDto {
  const dueDate = toCalendarDate(row.round.dueDate);
  return {
    id: row.id,
    roundNumber: row.round.number,
    dueDate,
    membershipId: row.membership.id,
    displayName: row.membership.user.displayName,
    amountDue: row.amountDue,
    status: row.status,
    displayStatus: displayStatus({ status: row.status, dueDate }, gracePeriodDays, today),
    confirmedAt: toIso(row.confirmedAt),
    declarations: row.declarations.map(toDeclarationDto),
  };
}

export const payoutInclude = {
  round: { select: { number: true } },
  recordedBy: userSummary,
} satisfies Prisma.PayoutInclude;

export type PayoutRow = Prisma.PayoutGetPayload<{ include: typeof payoutInclude }>;

export function toPayoutDto(row: PayoutRow): PayoutDto {
  return {
    id: row.id,
    roundNumber: row.round.number,
    amount: row.amount,
    method: row.method,
    reference: row.reference,
    paidAt: row.paidAt.toISOString(),
    confirmedBy: toUserSummary(row.recordedBy),
  };
}
