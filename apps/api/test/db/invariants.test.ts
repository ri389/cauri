import { AUDIT_GENESIS_HASH } from '@cauri/domain';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testDatabaseUrls } from '../database-urls.js';
import { createTestContext, uniquePhone, type TestContext } from '../helpers.js';

/**
 * The database enforces the money and audit invariants on its own, as the
 * restricted application role, even if the application code had a bug.
 */
let ctx: TestContext;
let owner: pg.Client;

beforeAll(async () => {
  ctx = await createTestContext();
  owner = new pg.Client({ connectionString: testDatabaseUrls().migrationUrl });
  await owner.connect();
});

afterAll(async () => {
  await owner.end();
  await ctx.close();
});

async function createActiveRound() {
  const user = await ctx.prisma.user.create({
    data: {
      phone: uniquePhone(),
      firstName: 'Akossiwa',
      lastName: 'Dossou',
      displayName: 'Akossiwa Dossou',
      passwordHash: 'x',
    },
  });
  const tontine = await ctx.prisma.tontine.create({
    data: {
      name: 'Tontine test',
      contributionAmount: 10_000,
      frequencyUnit: 'MONTH',
      frequencyInterval: 1,
      startDate: new Date('2027-01-05'),
      payoutOrderMode: 'MANUAL',
      status: 'ACTIVE',
      organizerId: user.id,
    },
  });
  const membership = await ctx.prisma.membership.create({
    data: { tontineId: tontine.id, userId: user.id, role: 'ORGANIZER', payoutPosition: 1 },
  });
  const round = await ctx.prisma.round.create({
    data: {
      tontineId: tontine.id,
      number: 1,
      dueDate: new Date('2027-01-05'),
      beneficiaryId: membership.id,
      expectedPot: 20_000,
    },
  });
  const contribution = await ctx.prisma.contribution.create({
    data: { roundId: round.id, membershipId: membership.id, amountDue: 10_000 },
  });
  return { user, tontine, membership, round, contribution };
}

function auditEventData(tontineId: string, actorId: string, seq: number) {
  return {
    tontineId,
    seq,
    actorId,
    action: 'TONTINE_CREATED' as const,
    entityType: 'Tontine',
    entityId: tontineId,
    data: {},
    occurredAt: new Date(),
    prevHash: AUDIT_GENESIS_HASH,
    hash: 'a'.repeat(64),
  };
}

describe('money constraints', () => {
  it('rejects contribution amounts outside the allowed range', async () => {
    const { tontine } = await createActiveRound();
    await expect(
      ctx.prisma.tontine.update({ where: { id: tontine.id }, data: { contributionAmount: 100 } }),
    ).rejects.toThrow(/contribution_amount_check/);
  });

  it('rejects zero or negative amounts', async () => {
    const { round, contribution } = await createActiveRound();
    await expect(
      ctx.prisma.contribution.update({ where: { id: contribution.id }, data: { amountDue: 0 } }),
    ).rejects.toThrow(/amount_due_check/);
    await expect(
      ctx.prisma.round.update({ where: { id: round.id }, data: { expectedPot: -1 } }),
    ).rejects.toThrow(/expected_pot_check/);
  });

  it('requires confirmed_at exactly when a contribution is confirmed', async () => {
    const { contribution } = await createActiveRound();
    await expect(
      ctx.prisma.contribution.update({
        where: { id: contribution.id },
        data: { status: 'CONFIRMED' },
      }),
    ).rejects.toThrow(/confirmed_at_check/);
  });

  it('allows a single payout per round', async () => {
    const { round, user } = await createActiveRound();
    const payout = {
      roundId: round.id,
      amount: 20_000,
      method: 'CASH' as const,
      recordedById: user.id,
    };
    await ctx.prisma.payout.create({ data: payout });
    await expect(ctx.prisma.payout.create({ data: payout })).rejects.toThrow(/Unique constraint/);
  });
});

describe('one active declaration per contribution', () => {
  it('refuses a second pending declaration, but allows one after a rejection', async () => {
    const { contribution, user } = await createActiveRound();
    const declaration = {
      contributionId: contribution.id,
      declaredById: user.id,
      method: 'MTN_MOMO' as const,
      amount: 10_000,
    };
    const first = await ctx.prisma.paymentDeclaration.create({ data: declaration });
    await expect(ctx.prisma.paymentDeclaration.create({ data: declaration })).rejects.toThrow(
      /Unique constraint/,
    );

    await ctx.prisma.paymentDeclaration.update({
      where: { id: first.id },
      data: { status: 'REJECTED', rejectionReason: 'Référence introuvable' },
    });
    await expect(
      ctx.prisma.paymentDeclaration.create({ data: declaration }),
    ).resolves.toBeDefined();
  });

  it('requires a reason exactly when a declaration is rejected', async () => {
    const { contribution, user } = await createActiveRound();
    const created = await ctx.prisma.paymentDeclaration.create({
      data: {
        contributionId: contribution.id,
        declaredById: user.id,
        method: 'CASH',
        amount: 10_000,
      },
    });
    await expect(
      ctx.prisma.paymentDeclaration.update({
        where: { id: created.id },
        data: { status: 'REJECTED' },
      }),
    ).rejects.toThrow(/rejection_check/);
  });
});

describe('append-only audit log', () => {
  it('lets the application insert and read events', async () => {
    const { tontine, user } = await createActiveRound();
    await ctx.prisma.auditEvent.create({ data: auditEventData(tontine.id, user.id, 1) });
    await expect(ctx.prisma.auditEvent.count({ where: { tontineId: tontine.id } })).resolves.toBe(
      1,
    );
  });

  it('denies UPDATE and DELETE to the application role', async () => {
    const { tontine, user } = await createActiveRound();
    const event = await ctx.prisma.auditEvent.create({
      data: auditEventData(tontine.id, user.id, 1),
    });
    await expect(
      ctx.prisma.auditEvent.update({ where: { id: event.id }, data: { data: { forged: true } } }),
    ).rejects.toThrow(/permission denied/);
    await expect(ctx.prisma.auditEvent.delete({ where: { id: event.id } })).rejects.toThrow(
      /permission denied/,
    );
  });

  it('refuses UPDATE, DELETE and TRUNCATE even to the owner role', async () => {
    const { tontine, user } = await createActiveRound();
    const event = await ctx.prisma.auditEvent.create({
      data: auditEventData(tontine.id, user.id, 1),
    });
    await expect(
      owner.query('UPDATE audit_events SET data = \'{"forged":true}\' WHERE id = $1', [
        event.id.toString(),
      ]),
    ).rejects.toThrow(/append-only/);
    await expect(
      owner.query('DELETE FROM audit_events WHERE id = $1', [event.id.toString()]),
    ).rejects.toThrow(/append-only/);
    await expect(owner.query('TRUNCATE audit_events CASCADE')).rejects.toThrow(/append-only/);
  });

  it('enforces a unique position in each chain and well-formed hashes', async () => {
    const { tontine, user } = await createActiveRound();
    await ctx.prisma.auditEvent.create({ data: auditEventData(tontine.id, user.id, 1) });
    await expect(
      ctx.prisma.auditEvent.create({ data: auditEventData(tontine.id, user.id, 1) }),
    ).rejects.toThrow(/Unique constraint/);
    await expect(
      ctx.prisma.auditEvent.create({
        data: { ...auditEventData(tontine.id, user.id, 2), hash: 'nope' },
      }),
    ).rejects.toThrow(/hash_check/);
  });

  it('prevents the application role from altering the schema', async () => {
    await expect(
      ctx.prisma.$executeRawUnsafe('DROP TRIGGER audit_events_no_truncate ON audit_events'),
    ).rejects.toThrow(/must be owner/);
  });
});
