/**
 * Demo data: a few tontines at different stages, with a believable history.
 *
 * Everything goes through the application services, with a clock moved into
 * the past: the audit chains, the random draw and the payment history are
 * exactly what real usage would have produced, and verify like real ones.
 *
 * Run with `pnpm --filter @cauri/api db:seed`. Does nothing if the demo
 * accounts already exist.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createTontineBodySchema, fullName, type CreateTontineBody } from '@cauri/contracts';
import { createPrismaClient } from '../src/db/prisma.js';
import { fixedClock, today } from '../src/lib/clock.js';
import { argon2Hasher } from '../src/modules/auth/passwords.js';
import { PaymentService, type PaymentInput } from '../src/modules/payments/payment-service.js';
import { MembershipService } from '../src/modules/tontines/membership-service.js';
import { TontineService } from '../src/modules/tontines/tontine-service.js';

const rootEnv = new URL('../../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export const DEMO_PASSWORD = 'demo-cauri-2026';

const DEMO_USERS = [
  { key: 'akossiwa', phone: '+2290197000001', firstName: 'Akossiwa', lastName: 'Agbodjan' },
  { key: 'bio', phone: '+2290197000002', firstName: 'Bio', lastName: 'Gounou' },
  { key: 'chabi', phone: '+2290197000003', firstName: 'Chabi', lastName: 'Orou' },
  { key: 'dossou', phone: '+2290197000004', firstName: 'Dossou', lastName: 'Hounkpatin' },
  { key: 'edwige', phone: '+2290197000005', firstName: 'Edwige', lastName: 'Ahouansou' },
  { key: 'fifame', phone: '+2290197000006', firstName: 'Fifamè', lastName: 'Zinsou' },
  { key: 'gildas', phone: '+2290197000007', firstName: 'Gildas', lastName: 'Kpadonou' },
] as const;
type DemoUser = (typeof DEMO_USERS)[number]['key'];

const DAY_MS = 24 * 60 * 60 * 1000;
const realNow = new Date();
const clock = fixedClock(realNow);
/** Moves the clock to `days` days before now (minus a few hours, to stay in the past). */
const travelTo = (days: number, hoursBefore = 0) => {
  clock.set(new Date(realNow.getTime() - days * DAY_MS - hoursBefore * 60 * 60 * 1000));
};
const dateDaysAgo = (days: number) =>
  today(fixedClock(new Date(realNow.getTime() - days * DAY_MS)));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is not set');
const prisma = createPrismaClient(databaseUrl);
const tontines = new TontineService({ prisma, clock });
const memberships = new MembershipService({ prisma, clock });
const payments = new PaymentService({ prisma, clock });

const MOMO: PaymentInput = { method: 'MTN_MOMO', reference: null };
const MOOV: PaymentInput = { method: 'MOOV_MONEY', reference: null };
const CASH: PaymentInput = { method: 'CASH', reference: null };
const keyed = (userId: string) => ({ userId, idempotencyKey: randomUUID() });

async function createUsers(): Promise<Record<DemoUser, string>> {
  const passwordHash = await argon2Hasher.hash(DEMO_PASSWORD);
  const ids = {} as Record<DemoUser, string>;
  for (const user of DEMO_USERS) {
    const created = await prisma.user.create({
      data: {
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        displayName: fullName(user.firstName, user.lastName),
        passwordHash,
        createdAt: new Date(realNow.getTime() - 120 * DAY_MS),
      },
    });
    ids[user.key] = created.id;
  }
  return ids;
}

async function createWithMembers(
  organizerId: string,
  memberIds: readonly string[],
  body: CreateTontineBody,
) {
  const tontine = await tontines.create(
    { userId: organizerId },
    createTontineBodySchema.parse(body),
  );
  const { code } = await memberships.createInvitation({ userId: organizerId }, tontine.id);
  for (const userId of memberIds) await memberships.accept({ userId }, code);
  return tontine.id;
}

async function roundsOf(tontineId: string) {
  return prisma.round.findMany({
    where: { tontineId },
    orderBy: { number: 'asc' },
    include: { contributions: { include: { membership: { select: { userId: true } } } } },
  });
}

type RoundRow = Awaited<ReturnType<typeof roundsOf>>[number];

/**
 * Members declare by mobile money the day before the due date, then on the
 * due date the organizer adds their own cash and confirms every declaration.
 */
async function collectRound(organizerId: string, round: RoundRow, daysAgoDue: number) {
  await declareAndConfirm(
    organizerId,
    round.contributions.filter((c) => c.membership.userId !== organizerId),
    daysAgoDue,
  );
  const own = round.contributions.find((c) => c.membership.userId === organizerId);
  if (own) {
    travelTo(daysAgoDue, 2);
    await payments.recordPayment(keyed(organizerId), own.id, CASH);
  }
}

async function declareAndConfirm(
  organizerId: string,
  contributions: RoundRow['contributions'],
  daysAgoDue: number,
) {
  const declarationIds: string[] = [];
  for (const [index, contribution] of contributions.entries()) {
    travelTo(daysAgoDue + 1, 12 - index);
    const declared = await payments.declare(
      keyed(contribution.membership.userId),
      contribution.id,
      index % 2 === 0 ? MOMO : MOOV,
    );
    declarationIds.push(declared.body.declarations[0]?.id ?? '');
  }
  for (const [index, declarationId] of declarationIds.entries()) {
    travelTo(daysAgoDue, 6 - index * 0.5);
    await payments.confirm({ userId: organizerId }, declarationId);
  }
}

/** Weekly market tontine, in progress: round 5 has a late member and a pending review. */
async function seedMarketTontine(u: Record<DemoUser, string>) {
  const memberIds = [u.bio, u.chabi, u.dossou, u.edwige, u.fifame];
  travelTo(38);
  const tontineId = await createWithMembers(u.akossiwa, memberIds, {
    name: 'Tontine du marché Dantokpa',
    contributionAmount: 5000,
    frequency: { unit: 'WEEK', interval: 1 },
    startDate: dateDaysAgo(35),
    payoutOrderMode: 'RANDOM_DRAW',
    gracePeriodDays: 1,
  });
  travelTo(37);
  await tontines.lockMembers({ userId: u.akossiwa }, tontineId);
  travelTo(36);
  await tontines.start({ userId: u.akossiwa }, tontineId);

  const rounds = await roundsOf(tontineId);
  // Rounds are due 35, 28, 21, 14, 7 and 0 days ago.
  for (const [index, round] of rounds.slice(0, 4).entries()) {
    const due = 35 - index * 7;
    await collectRound(u.akossiwa, round, due);
    travelTo(due - 1);
    await payments.recordPayout(keyed(u.akossiwa), round.id, MOMO);
  }

  // Round 5 (due a week ago): most paid, one member late, one declaration waiting.
  const [round5, round6] = [rounds[4], rounds[5]];
  if (!round5 || !round6) throw new Error('Missing rounds');
  const contributionOf = (round: RoundRow, userId: string) => {
    const found = round.contributions.find((c) => c.membership.userId === userId);
    if (!found) throw new Error('Missing contribution');
    return found.id;
  };
  await declareAndConfirm(
    u.akossiwa,
    round5.contributions.filter((c) => [u.bio, u.chabi, u.dossou].includes(c.membership.userId)),
    7,
  );
  travelTo(7, 1);
  await payments.recordPayment(keyed(u.akossiwa), contributionOf(round5, u.akossiwa), CASH);

  // Round 6 (due today): a declaration rejected, then made again.
  travelTo(2, 5);
  const first = await payments.declare(keyed(u.chabi), contributionOf(round6, u.chabi), MOMO);
  travelTo(2, 3);
  await payments.reject(
    { userId: u.akossiwa },
    first.body.declarations[0]?.id ?? '',
    'Aucun transfert reçu sur mon compte MoMo',
  );
  // Edwige pays round 5 late; Fifamè has not paid yet.
  travelTo(1, 2);
  await payments.declare(keyed(u.edwige), contributionOf(round5, u.edwige), {
    method: 'MTN_MOMO',
    reference: 'MP-DEMO-4471',
  });
  travelTo(0, 1);
  await payments.declare(keyed(u.chabi), contributionOf(round6, u.chabi), {
    method: 'MTN_MOMO',
    reference: 'MP-DEMO-5120',
  });
}

/** Monthly family tontine, completed. Akossiwa is a simple member here. */
async function seedFamilyTontine(u: Record<DemoUser, string>) {
  const memberIds = [u.akossiwa, u.gildas];
  travelTo(100);
  const tontineId = await createWithMembers(u.bio, memberIds, {
    name: 'Famille Gounou',
    contributionAmount: 20_000,
    frequency: { unit: 'MONTH', interval: 1 },
    startDate: dateDaysAgo(95),
    payoutOrderMode: 'MANUAL',
  });
  travelTo(99);
  await tontines.lockMembers({ userId: u.bio }, tontineId);
  const members = await prisma.membership.findMany({
    where: { tontineId },
    orderBy: { joinedAt: 'asc' },
  });
  // Gildas first (a family expense), then Akossiwa, then Bio.
  const byUser = new Map(members.map((m) => [m.userId, m.id]));
  const order = [u.gildas, u.akossiwa, u.bio].map((id) => byUser.get(id) ?? '');
  await tontines.setPayoutOrder({ userId: u.bio }, tontineId, order);
  travelTo(98);
  await tontines.start({ userId: u.bio }, tontineId);

  const rounds = await roundsOf(tontineId);
  for (const round of rounds) {
    const daysAgoDue = Math.round((realNow.getTime() - round.dueDate.getTime()) / DAY_MS);
    await collectRound(u.bio, round, daysAgoDue);
    travelTo(daysAgoDue - 1);
    await payments.recordPayout(keyed(u.bio), round.id, CASH);
  }
}

/** Monthly savings between colleagues, still gathering members. */
async function seedDraftTontine(u: Record<DemoUser, string>) {
  travelTo(3);
  await createWithMembers(u.akossiwa, [u.dossou, u.gildas], {
    name: 'Épargne des collègues',
    contributionAmount: 25_000,
    frequency: { unit: 'MONTH', interval: 1 },
    startDate: dateDaysAgo(-20),
    payoutOrderMode: 'RANDOM_DRAW',
    gracePeriodDays: 3,
  });
}

async function main() {
  const existing = await prisma.user.findUnique({ where: { phone: DEMO_USERS[0].phone } });
  if (existing) {
    process.stdout.write('Demo data already present: nothing to do.\n');
    return;
  }
  const users = await createUsers();
  await seedFamilyTontine(users);
  await seedMarketTontine(users);
  await seedDraftTontine(users);
  process.stdout.write(
    `Demo data created. Sign in with ${DEMO_USERS[0].phone} (or …002 to …007), password "${DEMO_PASSWORD}".\n`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
