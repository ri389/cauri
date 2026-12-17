import { authResponseSchema, memberListSchema, problemSchema, userSchema } from '@cauri/contracts';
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
  signIn,
  signUp,
  tontineWithMembers,
  type TestUser,
} from '../factories.js';
import { createTestContext, FakeMailer, uniquePhone, type TestContext } from '../helpers.js';

const clock = fixedClock('2026-12-14T09:00:00Z');
const mailer = new FakeMailer();
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ clock, mailer });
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

const requestCode = (identifier: string) => post('/auth/password-reset/request', { identifier });

const resetWith = (identifier: string, code: string, newPassword = NEW_PASSWORD) =>
  post('/auth/password-reset/confirm', { identifier, code, newPassword });

const login = (identifier: string, password: string) =>
  post('/auth/login', { identifier, password });

const errorCode = (response: { json(): unknown }) => problemSchema.parse(response.json()).code;

const addressOf = (user: TestUser) => `${user.userId.slice(-12)}@exemple.bj`;

const askEmailCode = (user: TestUser, email: string, currentPassword = PASSWORD) =>
  user.api.post('/me/email', { email, currentPassword });

const confirmEmail = (user: TestUser, code: string) => user.api.post('/me/email/confirm', { code });

/** A new account with a confirmed email address, as the reset flow needs. */
async function signUpWithEmail(displayName: string) {
  const user = await signUp(ctx, displayName);
  const email = addressOf(user);
  expectStatus(await askEmailCode(user, email), 202);
  expectStatus(await confirmEmail(user, mailer.lastCode(email) ?? ''), 200);
  return { ...user, email };
}

/** A code that is not the one sent (same length). */
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

describe('forgotten password', () => {
  it('emails a code, sets the new password, signs in and closes the old sessions', async () => {
    const user = await signUpWithEmail('Afi Mensah');
    // The person gives their address (any case): the code goes there.
    expectStatus(await requestCode(` ${user.email.toUpperCase()} `), 202);
    const sent = mailer.sent.at(-1);
    expect(sent?.to).toBe(user.email);
    expect(sent?.subject).toContain('changer de mot de passe');
    const code = mailer.lastCode(user.email);
    expect(code).toMatch(/^\d{6}$/);

    const body = expectBody(await resetWith(user.email, code ?? ''), 200, authResponseSchema);
    expect(body.user).toMatchObject({ id: user.userId, email: user.email });
    // The session opened before the reset is closed; the new one works.
    expect((await user.api.get('/me')).statusCode).toBe(401);
    expectStatus(await apiClient(ctx, body.tokens.accessToken).get('/me'), 200);

    expect((await login(user.phone, PASSWORD)).statusCode).toBe(401);
    expectStatus(await login(user.phone, NEW_PASSWORD), 200);
  });

  it('also finds the account by its number, and still emails the code', async () => {
    const user = await signUpWithEmail('Yawa Dzidzo');
    expectStatus(await requestCode(user.phone), 202);
    expect(mailer.sent.at(-1)?.to).toBe(user.email);
    const code = mailer.lastCode(user.email) ?? '';
    expectStatus(await resetWith(user.phone, code), 200);
  });

  it('answers the same for an unknown address, and sends nothing', async () => {
    const before = mailer.sent.length;
    expectStatus(await requestCode('personne@cauri.test'), 202);
    expect(mailer.sent.length).toBe(before);
    expect(errorCode(await resetWith('personne@cauri.test', '123456'))).toBe('RESET_CODE_INVALID');
  });

  it('answers the same for an unknown number, and sends nothing', async () => {
    const phone = uniquePhone();
    const before = mailer.sent.length;
    expectStatus(await requestCode(phone), 202);
    expect(mailer.sent.length).toBe(before);
    const response = await resetWith(phone, '123456');
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('RESET_CODE_INVALID');
  });

  it('accepts a code only once', async () => {
    const user = await signUpWithEmail('Kofi Agbo');
    await requestCode(user.phone);
    const code = mailer.lastCode(user.email) ?? '';
    expectStatus(await resetWith(user.phone, code), 200);
    expect(errorCode(await resetWith(user.phone, code, 'Encore-autre3'))).toBe(
      'RESET_CODE_INVALID',
    );
  });

  it('rejects an expired code', async () => {
    const user = await signUpWithEmail('Yao Koffi');
    await requestCode(user.phone);
    const code = mailer.lastCode(user.email) ?? '';
    advance(RESET_CODE_TTL_MS + 1);
    expect(errorCode(await resetWith(user.phone, code))).toBe('RESET_CODE_INVALID');
  });

  it('kills a code after too many wrong guesses, even if the right one comes next', async () => {
    const user = await signUpWithEmail('Essi Ahouansou');
    await requestCode(user.phone);
    const code = mailer.lastCode(user.email) ?? '';
    for (let attempt = 0; attempt < RESET_CODE_MAX_ATTEMPTS; attempt++) {
      expect((await resetWith(user.phone, wrong(code))).statusCode).toBe(422);
    }
    expect(errorCode(await resetWith(user.phone, code))).toBe('RESET_CODE_INVALID');
  });

  it('keeps only the latest code valid', async () => {
    const user = await signUpWithEmail('Sena Houngbo');
    await requestCode(user.phone);
    const first = mailer.lastCode(user.email) ?? '';
    await requestCode(user.phone);
    const second = mailer.lastCode(user.email) ?? '';
    if (first !== second) {
      expect(errorCode(await resetWith(user.phone, first))).toBe('RESET_CODE_INVALID');
    }
    expectStatus(await resetWith(user.phone, second), 200);
  });

  it('sends at most a few codes per hour, silently', async () => {
    const user = await signUpWithEmail('Rachida Bello');
    const count = () =>
      mailer.sent.filter(
        (email) => email.to === user.email && email.subject.includes('mot de passe'),
      ).length;
    for (let index = 0; index < RESET_CODES_PER_HOUR + 2; index++) {
      expectStatus(await requestCode(user.phone), 202);
    }
    expect(count()).toBe(RESET_CODES_PER_HOUR);
    advance(HOUR + 1);
    await requestCode(user.phone);
    expect(count()).toBe(RESET_CODES_PER_HOUR + 1);
  });

  it('sends nothing to an account without a confirmed address, and answers the same', async () => {
    const user = await signUp(ctx, 'Sans Adresse');
    // Accounts opened before sign-up asked for an address have none.
    await ctx.prisma.user.update({
      where: { id: user.userId },
      data: { email: null, emailVerifiedAt: null },
    });
    const before = mailer.sent.length;
    expectStatus(await requestCode(user.phone), 202);
    expect(mailer.sent.length).toBe(before);
  });

  it('answers the same when the email cannot be sent', async () => {
    const user = await signUpWithEmail('Panne Fournisseur');
    mailer.failing = true;
    try {
      expectStatus(await requestCode(user.phone), 202);
    } finally {
      mailer.failing = false;
    }
  });

  it('validates the code format and the new password rules', async () => {
    const user = await signUpWithEmail('Abla Dossa');
    expect((await resetWith(user.phone, '12ab56')).statusCode).toBe(400);
    expect((await resetWith(user.phone, '123456', 'faible')).statusCode).toBe(400);
  });
});

describe('email address', () => {
  it('is saved only once the code sent to it comes back', async () => {
    const user = await signUp(ctx, 'Awa Sanni');
    const email = addressOf(user);
    expectStatus(await askEmailCode(user, ` ${email.toUpperCase()} `), 202);
    const sent = mailer.sent.at(-1);
    expect(sent?.to).toBe(email);
    // Until then, the account keeps the address confirmed at sign-up.
    expect(expectBody(await user.api.get('/me'), 200, userSchema).email).toBe(user.email);

    const updated = expectBody(
      await confirmEmail(user, mailer.lastCode(email) ?? ''),
      200,
      userSchema,
    );
    expect(updated.email).toBe(email);
  });

  it('requires the current password', async () => {
    const user = await signUp(ctx, 'Komi Lawson');
    const before = mailer.sent.length;
    const response = await askEmailCode(user, addressOf(user), 'Pas-le-bon1');
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('INVALID_CREDENTIALS');
    expect(mailer.sent.length).toBe(before);
  });

  it('rejects a wrong or expired code', async () => {
    const user = await signUp(ctx, 'Edem Akue');
    const email = addressOf(user);
    await askEmailCode(user, email);
    const code = mailer.lastCode(email) ?? '';
    expect(errorCode(await confirmEmail(user, wrong(code)))).toBe('EMAIL_CODE_INVALID');
    advance(RESET_CODE_TTL_MS + 1);
    // The access token has expired too: sign in again.
    expect(errorCode(await confirmEmail(await signIn(ctx, user), code))).toBe('EMAIL_CODE_INVALID');
  });

  it('refuses an address used by another account', async () => {
    const first = await signUpWithEmail('Premier Titulaire');
    const second = await signUp(ctx, 'Second Demandeur');
    const response = await askEmailCode(second, first.email);
    expect(response.statusCode).toBe(409);
    expect(errorCode(response)).toBe('EMAIL_ALREADY_USED');
  });

  it('limits the codes per hour', async () => {
    const user = await signUp(ctx, 'Trop Pressé');
    for (let index = 0; index < RESET_CODES_PER_HOUR; index++) {
      expectStatus(await askEmailCode(user, addressOf(user)), 202);
    }
    const response = await askEmailCode(user, addressOf(user));
    expect(response.statusCode).toBe(429);
    advance(HOUR + 1);
    expectStatus(await askEmailCode(await signIn(ctx, user), addressOf(user)), 202);
  });

  it('tells the person when the email cannot be sent', async () => {
    const user = await signUp(ctx, 'Adresse Fausse');
    mailer.failing = true;
    try {
      const response = await askEmailCode(user, addressOf(user));
      expect(response.statusCode).toBe(503);
      expect(errorCode(response)).toBe('EMAIL_NOT_SENT');
    } finally {
      mailer.failing = false;
    }
  });

  it('warns the previous address when it is replaced', async () => {
    const user = await signUpWithEmail('Changement Adresse');
    const next = `nouvelle.${user.email}`;
    await askEmailCode(user, next);
    expectStatus(await confirmEmail(user, mailer.lastCode(next) ?? ''), 200);
    const notice = mailer.sent.at(-1);
    expect(notice?.to).toBe(user.email);
    expect(notice?.text).toContain(next);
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
    const user = await signUpWithEmail('Gisèle Adjovi');
    const response = await deleteAccount(user.token, PASSWORD);
    expectStatus(response, 204);

    expect((await user.api.get('/me')).statusCode).toBe(401);
    expect((await login(user.phone, PASSWORD)).statusCode).toBe(401);

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    expect(row).toMatchObject({
      phone: null,
      email: null,
      passwordHash: null,
      firstName: '',
      lastName: '',
      displayName: DELETED_ACCOUNT_NAME,
      avatarUpdatedAt: null,
    });
    expect(row.deletedAt).not.toBeNull();
    expect(await ctx.prisma.session.count({ where: { userId: user.userId } })).toBe(0);

    // The number and the address can open a new account.
    expectStatus(
      await post('/auth/register/code', {
        phone: user.phone,
        email: user.email,
        firstName: 'Gisèle',
      }),
      202,
    );
    const again = await post('/auth/register', {
      phone: user.phone,
      email: user.email,
      code: mailer.lastCode(user.email),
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
