import { authResponseSchema, memberListSchema, problemSchema } from '@cauri/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../../src/lib/clock.js';
import {
  DELETED_ACCOUNT_NAME,
  RESET_CODE_MAX_ATTEMPTS,
  RESET_CODE_TTL_MS,
  RESET_CODES_PER_HOUR,
} from '../../src/modules/auth/auth-service.js';
import {
  apiClient,
  createTontine,
  expectBody,
  expectStatus,
  invite,
  join,
  signUp,
  tontineWithMembers,
} from '../factories.js';
import { createTestContext, FakeSms, uniquePhone, type TestContext } from '../helpers.js';

const clock = fixedClock('2026-12-14T09:00:00Z');
const sms = new FakeSms();
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ clock, sms });
});

afterAll(async () => {
  await ctx.close();
});

const PASSWORD = 'Motdepasse-solide1';
const NEW_PASSWORD = 'Nouveau-secret2';
const HOUR = 60 * 60_000;

function advance(ms: number) {
  clock.set(new Date(clock.now().getTime() + ms));
}

const post = (url: string, payload: object) =>
  ctx.app.inject({ method: 'POST', url: `/api/v1${url}`, payload });

const requestCode = (phone: string) => post('/auth/password-reset/request', { phone });

const resetWith = (phone: string, code: string, newPassword = NEW_PASSWORD) =>
  post('/auth/password-reset/confirm', { phone, code, newPassword });

const login = (phone: string, password: string) => post('/auth/login', { phone, password });

const errorCode = (response: { json(): unknown }) => problemSchema.parse(response.json()).code;

/** A code that is not the one sent (same length). */
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

describe('forgotten password', () => {
  it('sends a code by SMS, sets the new password, signs in and closes the old sessions', async () => {
    const user = await signUp(ctx, 'Afi Mensah');
    expectStatus(await requestCode(user.phone), 202);
    const code = sms.lastCode(user.phone);
    expect(code).toMatch(/^\d{6}$/);

    const body = expectBody(await resetWith(user.phone, code ?? ''), 200, authResponseSchema);
    expect(body.user).toMatchObject({ id: user.userId, phoneVerified: true });
    // The session opened before the reset is closed; the new one works.
    expect((await user.api.get('/me')).statusCode).toBe(401);
    expectStatus(await apiClient(ctx, body.tokens.accessToken).get('/me'), 200);

    expect((await login(user.phone, PASSWORD)).statusCode).toBe(401);
    expectStatus(await login(user.phone, NEW_PASSWORD), 200);
  });

  it('answers the same for an unknown number, and sends nothing', async () => {
    const phone = uniquePhone();
    const before = sms.sent.length;
    expectStatus(await requestCode(phone), 202);
    expect(sms.sent.length).toBe(before);
    const response = await resetWith(phone, '123456');
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('RESET_CODE_INVALID');
  });

  it('accepts a code only once', async () => {
    const user = await signUp(ctx, 'Kofi Agbo');
    await requestCode(user.phone);
    const code = sms.lastCode(user.phone) ?? '';
    expectStatus(await resetWith(user.phone, code), 200);
    expect(errorCode(await resetWith(user.phone, code, 'Encore-autre3'))).toBe(
      'RESET_CODE_INVALID',
    );
  });

  it('rejects an expired code', async () => {
    const user = await signUp(ctx, 'Yao Koffi');
    await requestCode(user.phone);
    const code = sms.lastCode(user.phone) ?? '';
    advance(RESET_CODE_TTL_MS + 1);
    expect(errorCode(await resetWith(user.phone, code))).toBe('RESET_CODE_INVALID');
  });

  it('kills a code after too many wrong guesses, even if the right one comes next', async () => {
    const user = await signUp(ctx, 'Essi Ahouansou');
    await requestCode(user.phone);
    const code = sms.lastCode(user.phone) ?? '';
    for (let attempt = 0; attempt < RESET_CODE_MAX_ATTEMPTS; attempt++) {
      expect((await resetWith(user.phone, wrong(code))).statusCode).toBe(422);
    }
    expect(errorCode(await resetWith(user.phone, code))).toBe('RESET_CODE_INVALID');
  });

  it('keeps only the latest code valid', async () => {
    const user = await signUp(ctx, 'Sena Houngbo');
    await requestCode(user.phone);
    const first = sms.lastCode(user.phone) ?? '';
    await requestCode(user.phone);
    const second = sms.lastCode(user.phone) ?? '';
    if (first !== second) {
      expect(errorCode(await resetWith(user.phone, first))).toBe('RESET_CODE_INVALID');
    }
    expectStatus(await resetWith(user.phone, second), 200);
  });

  it('sends at most a few codes per hour, silently', async () => {
    const user = await signUp(ctx, 'Rachida Bello');
    const count = () => sms.sent.filter((message) => message.to === user.phone).length;
    for (let index = 0; index < RESET_CODES_PER_HOUR + 2; index++) {
      expectStatus(await requestCode(user.phone), 202);
    }
    expect(count()).toBe(RESET_CODES_PER_HOUR);
    advance(HOUR + 1);
    await requestCode(user.phone);
    expect(count()).toBe(RESET_CODES_PER_HOUR + 1);
  });

  it('validates the code format and the new password rules', async () => {
    const user = await signUp(ctx, 'Abla Dossa');
    expect((await resetWith(user.phone, '12ab56')).statusCode).toBe(400);
    expect((await resetWith(user.phone, '123456', 'faible')).statusCode).toBe(400);
  });
});

describe('account deletion', () => {
  const deleteAccount = (token: string, currentPassword: string) =>
    ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/me',
      headers: { authorization: `Bearer ${token}` },
      payload: { currentPassword },
    });

  it('erases personal data, closes the sessions and frees the phone number', async () => {
    const user = await signUp(ctx, 'Gisèle Adjovi');
    const response = await deleteAccount(user.token, PASSWORD);
    expectStatus(response, 204);

    expect((await user.api.get('/me')).statusCode).toBe(401);
    expect((await login(user.phone, PASSWORD)).statusCode).toBe(401);

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(row).toMatchObject({
      phone: null,
      passwordHash: null,
      firstName: '',
      lastName: '',
      displayName: DELETED_ACCOUNT_NAME,
      avatarUpdatedAt: null,
    });
    expect(row.deletedAt).not.toBeNull();
    expect(await ctx.prisma.session.count({ where: { userId: user.userId } })).toBe(0);

    // The number can open a new account.
    const again = await post('/auth/register', {
      phone: user.phone,
      password: PASSWORD,
      firstName: 'Gisèle',
      lastName: 'Adjovi',
    });
    expect(again.statusCode).toBe(201);
  });

  it('requires the current password', async () => {
    const user = await signUp(ctx, 'Mawuli Akakpo');
    const response = await deleteAccount(user.token, 'Pas-le-bon1');
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('INVALID_CREDENTIALS');
    expectStatus(await user.api.get('/me'), 200);
  });

  it('is refused while the person is in a tontine in preparation, and allowed once they leave', async () => {
    const { members, tontine } = await tontineWithMembers(ctx, 2);
    const member = members[0];
    if (!member) throw new Error('missing member');
    const refused = await deleteAccount(member.token, PASSWORD);
    expect(refused.statusCode).toBe(409);
    expect(errorCode(refused)).toBe('ACCOUNT_HAS_ACTIVE_TONTINES');

    expectStatus(await member.api.post(`/tontines/${tontine.id}/leave`), 204);
    expectStatus(await deleteAccount(member.token, PASSWORD), 204);
  });

  it('is refused for the organizer until the tontine is cancelled', async () => {
    const organizer = await signUp(ctx, 'Organisateur Kpade');
    const tontine = await createTontine(organizer);
    expect((await deleteAccount(organizer.token, PASSWORD)).statusCode).toBe(409);
    expectStatus(await organizer.api.post(`/tontines/${tontine.id}/cancel`), 200);
    expectStatus(await deleteAccount(organizer.token, PASSWORD), 204);
  });

  it('shows "Compte supprimé" without a phone number to the members of a finished tontine', async () => {
    const organizer = await signUp(ctx, 'Organisatrice Tossou');
    const tontine = await createTontine(organizer);
    const member = await signUp(ctx, 'Membre Partant');
    await join(member, await invite(organizer, tontine.id));
    // Cancelled tontines are over: the member may leave Cauri.
    expectStatus(await organizer.api.post(`/tontines/${tontine.id}/cancel`), 200);
    expectStatus(await deleteAccount(member.token, PASSWORD), 204);

    const list = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/members`),
      200,
      memberListSchema,
    );
    const gone = list.items.find((item) => item.userId === member.userId);
    expect(gone).toMatchObject({ displayName: DELETED_ACCOUNT_NAME, phone: null });
  });
});
