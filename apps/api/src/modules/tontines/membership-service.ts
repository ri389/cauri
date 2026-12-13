import { randomInt } from 'node:crypto';
import type {
  Invitation,
  InvitationPreview,
  MemberList,
  Tontine as TontineDto,
} from '@cauri/contracts';
import {
  assertCan,
  assertOpenForJoining,
  DomainError,
  MAX_MEMBERS,
  type JsonValue,
} from '@cauri/domain';
import type { PrismaClient } from '../../db/prisma.js';
import { requireActor, withTontineLock, type Tx } from '../../db/transactions.js';
import { loadTontineFacts, standingOf } from '../rounds/facts.js';
import { ApiError, notFound } from '../../lib/api-error.js';
import { today, type Clock } from '../../lib/clock.js';
import { toCalendarDate } from '../../lib/dates.js';
import { appendAuditEvent, type AuditEntry } from '../audit/audit-writer.js';
import {
  memberInclude,
  sortMembers,
  tontineInclude,
  toFrequency,
  toInvitationDto,
  toMemberDto,
  toTontineDto,
} from './mappers.js';
import type { RequestMeta } from './tontine-service.js';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const INVITATION_CODE_LENGTH = 22; // 22 × log2(62) ≈ 131 bits

export function generateInvitationCode(): string {
  return Array.from({ length: INVITATION_CODE_LENGTH }, () => BASE62[randomInt(62)]).join('');
}

const invitationInvalid = () =>
  new ApiError(404, 'INVITATION_INVALID', 'This invitation link is no longer valid');

/** Members, departures and WhatsApp invitation links. */
export class MembershipService {
  constructor(private readonly deps: { prisma: PrismaClient; clock: Clock }) {}

  async listMembers(userId: string, tontineId: string): Promise<MemberList> {
    const { prisma, clock } = this.deps;
    await requireActor(prisma, tontineId, userId);
    const [rows, tontine, facts] = await Promise.all([
      prisma.membership.findMany({
        where: { tontineId, status: 'ACTIVE' },
        include: memberInclude,
      }),
      prisma.tontine.findUniqueOrThrow({
        where: { id: tontineId },
        select: { gracePeriodDays: true },
      }),
      loadTontineFacts(prisma, tontineId),
    ]);
    const day = today(clock);
    return {
      items: sortMembers(rows).map((row) =>
        toMemberDto(row, standingOf(row.id, facts, tontine.gracePeriodDays, day)),
      ),
    };
  }

  async removeMember(meta: RequestMeta, tontineId: string, membershipId: string): Promise<void> {
    await withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'members.remove');
      const tontine = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertOpenForJoining(tontine.status);
      const target = await tx.membership.findFirst({
        where: { id: membershipId, tontineId, status: 'ACTIVE' },
        include: memberInclude,
      });
      if (!target) throw notFound('Member');
      if (target.role === 'ORGANIZER') {
        throw new DomainError('FORBIDDEN', 'The organizer cannot be removed');
      }
      await tx.membership.update({
        where: { id: membershipId },
        data: { status: 'REMOVED', leftAt: this.deps.clock.now() },
      });
      await this.audit(tx, meta, tontineId, 'MEMBER_REMOVED', 'Membership', membershipId, {
        membershipId,
        displayName: target.user.displayName,
      });
    });
  }

  async leave(meta: RequestMeta, tontineId: string): Promise<void> {
    await withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'tontine.leave');
      const tontine = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertOpenForJoining(tontine.status);
      const membership = await tx.membership.update({
        where: { id: actor.membershipId },
        data: { status: 'LEFT', leftAt: this.deps.clock.now() },
        include: memberInclude,
      });
      await this.audit(tx, meta, tontineId, 'MEMBER_LEFT', 'Membership', membership.id, {
        membershipId: membership.id,
        displayName: membership.user.displayName,
      });
    });
  }

  /** Creates the shareable link; the previous one stops working. */
  async createInvitation(meta: RequestMeta, tontineId: string): Promise<Invitation> {
    return withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'invitations.manage');
      const tontine = await tx.tontine.findUniqueOrThrow({ where: { id: tontineId } });
      assertOpenForJoining(tontine.status);
      await this.revokeActive(tx, meta, tontineId);
      const invitation = await tx.invitation.create({
        data: {
          tontineId,
          code: generateInvitationCode(),
          createdById: meta.userId,
          createdAt: this.deps.clock.now(),
        },
      });
      await this.audit(tx, meta, tontineId, 'INVITATION_CREATED', 'Invitation', invitation.id, {
        invitationId: invitation.id,
      });
      return toInvitationDto(invitation);
    });
  }

  async currentInvitation(userId: string, tontineId: string): Promise<Invitation> {
    const actor = await requireActor(this.deps.prisma, tontineId, userId);
    assertCan(actor, 'invitations.manage');
    const invitation = await this.deps.prisma.invitation.findFirst({
      where: { tontineId, ...this.activeWhere() },
      orderBy: { createdAt: 'desc' },
    });
    if (!invitation) throw notFound('Invitation');
    return toInvitationDto(invitation);
  }

  async revokeInvitation(meta: RequestMeta, tontineId: string): Promise<void> {
    await withTontineLock(this.deps.prisma, tontineId, async (tx) => {
      const actor = await requireActor(tx, tontineId, meta.userId);
      assertCan(actor, 'invitations.manage');
      if ((await this.revokeActive(tx, meta, tontineId)) === 0) throw notFound('Invitation');
    });
  }

  /** Public preview for the link landing page (no login needed). */
  async preview(code: string): Promise<InvitationPreview> {
    const invitation = await this.deps.prisma.invitation.findUnique({
      where: { code },
      include: { tontine: { include: tontineInclude } },
    });
    if (!invitation || !this.isUsable(invitation)) throw invitationInvalid();
    const { tontine } = invitation;
    return {
      code,
      tontine: {
        name: tontine.name,
        contributionAmount: tontine.contributionAmount,
        frequency: toFrequency(tontine),
        startDate: toCalendarDate(tontine.startDate),
        memberCount: tontine._count.memberships,
        organizerName: tontine.organizer.displayName,
      },
    };
  }

  /** Joins the tontine through its link. Former members can come back. */
  async accept(meta: RequestMeta, code: string): Promise<TontineDto> {
    const found = await this.deps.prisma.invitation.findUnique({
      where: { code },
      select: { tontineId: true },
    });
    if (!found) throw invitationInvalid();

    return withTontineLock(this.deps.prisma, found.tontineId, async (tx) => {
      // Re-read under the lock: the link may have been revoked meanwhile.
      const invitation = await tx.invitation.findUniqueOrThrow({
        where: { code },
        include: { tontine: true },
      });
      if (!this.isUsable(invitation)) throw invitationInvalid();
      const { tontineId } = invitation;

      const existing = await tx.membership.findUnique({
        where: { tontineId_userId: { tontineId, userId: meta.userId } },
      });
      if (existing?.status === 'ACTIVE') {
        throw new ApiError(409, 'ALREADY_MEMBER', 'You are already a member of this tontine');
      }
      const activeCount = await tx.membership.count({ where: { tontineId, status: 'ACTIVE' } });
      if (activeCount >= MAX_MEMBERS) {
        throw new DomainError(
          'TOO_MANY_MEMBERS',
          `A tontine accepts at most ${MAX_MEMBERS} members`,
        );
      }

      const now = this.deps.clock.now();
      const membership = existing
        ? await tx.membership.update({
            where: { id: existing.id },
            data: { status: 'ACTIVE', leftAt: null, joinedAt: now, payoutPosition: null },
            include: memberInclude,
          })
        : await tx.membership.create({
            data: { tontineId, userId: meta.userId, role: 'MEMBER', joinedAt: now },
            include: memberInclude,
          });
      await this.audit(tx, meta, tontineId, 'MEMBER_JOINED', 'Membership', membership.id, {
        membershipId: membership.id,
        displayName: membership.user.displayName,
        invitationId: invitation.id,
      });
      const row = await tx.tontine.findUniqueOrThrow({
        where: { id: tontineId },
        include: tontineInclude,
      });
      return toTontineDto(row, { membershipId: membership.id, role: membership.role });
    });
  }

  private activeWhere() {
    const now = this.deps.clock.now();
    return { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
  }

  private isUsable(invitation: {
    revokedAt: Date | null;
    expiresAt: Date | null;
    tontine: { status: string };
  }): boolean {
    const now = this.deps.clock.now();
    return (
      invitation.revokedAt === null &&
      (invitation.expiresAt === null || invitation.expiresAt > now) &&
      invitation.tontine.status === 'DRAFT'
    );
  }

  private async revokeActive(tx: Tx, meta: RequestMeta, tontineId: string): Promise<number> {
    const active = await tx.invitation.findMany({
      where: { tontineId, ...this.activeWhere() },
      select: { id: true },
    });
    for (const { id } of active) {
      await tx.invitation.update({ where: { id }, data: { revokedAt: this.deps.clock.now() } });
      await this.audit(tx, meta, tontineId, 'INVITATION_REVOKED', 'Invitation', id, {
        invitationId: id,
      });
    }
    return active.length;
  }

  private audit(
    tx: Tx,
    meta: RequestMeta,
    tontineId: string,
    action: AuditEntry['action'],
    entityType: string,
    entityId: string,
    data: JsonValue,
  ) {
    return appendAuditEvent(tx, this.deps.clock, {
      tontineId,
      actorId: meta.userId,
      action,
      entityType,
      entityId,
      data,
      requestId: meta.requestId,
    });
  }
}
