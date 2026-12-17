import { authResponseSchema, tokenPairSchema } from '@cauri/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../../src/lib/clock.js';
import { createTestContext, uniquePhone, type TestContext } from '../helpers.js';

const clock = fixedClock('2026-12-12T09:00:00Z');
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ clock });
});

afterAll(async () => {
  await ctx.close();
});

const PASSWORD = 'Motdepasse-solide1';
const MINUTE = 60_000;
const DAY = 86_400_000;

function advance(ms: number) {
  clock.set(new Date(clock.now().getTime() + ms));
}

/** Both sign-up steps: the code is read from the email, unless `code` is given. */
async function register(overrides: Record<string, unknown> = {}) {
  const phone = uniquePhone();
  const body = {
    phone,
    email: `${phone.slice(1)}@cauri.test`,
    password: PASSWORD,
    firstName: 'Akossiwa',
    lastName: 'Dossou',
    ...overrides,
  };
  const codeResponse = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/register/code',
    payload: { phone: body.phone, email: body.email, firstName: body.firstName },
  });
  const code = ctx.mailer.lastCode(body.email.trim().toLowerCase()) ?? '000000';
  const response = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { code, ...body },
  });
  return { phone, email: body.email, codeResponse, response };
}

async function registered(overrides: Record<string, unknown> = {}) {
  const { phone, email, response } = await register(overrides);
  expect(response.statusCode).toBe(201);
  return { phone, email, ...authResponseSchema.parse(response.json()) };
}

const me = (accessToken: string) =>
  ctx.app.inject({
    method: 'GET',
    url: '/api/v1/me',
    headers: { authorization: `Bearer ${accessToken}` },
  });

const refresh = (refreshToken: string) =>
  ctx.app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } });

const login = (phone: string, password = PASSWORD, extra: Record<string, unknown> = {}) =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { identifier: phone, password, ...extra },
  });

describe('registration', () => {
  it('creates an account, normalizes the phone and opens a session', async () => {
    const local = `01${uniquePhone().slice(-8)}`;
    const { response } = await register({
      phone: local,
      firstName: '  Bio   Yarou ',
      lastName: ' Guerra',
    });
    expect(response.statusCode).toBe(201);
    const body = authResponseSchema.parse(response.json());
    expect(body.user).toMatchObject({
      phone: `+229${local}`,
      firstName: 'Bio Yarou',
      lastName: 'Guerra',
      displayName: 'Bio Yarou Guerra',
      phoneVerified: false,
    });
    expect(body.tokens.accessTokenExpiresAt).toBe('2026-12-12T09:15:00.000Z');
    expect(body.tokens.refreshTokenExpiresAt).toBe('2027-01-11T09:00:00.000Z');
    expect((await me(body.tokens.accessToken)).json()).toMatchObject({ id: body.user.id });
  });

  it('stores only an argon2id hash of the password and of the refresh token', async () => {
    const { user, tokens } = await registered();
    const stored = await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.passwordHash).not.toContain(PASSWORD);
    const tokensInDb = await ctx.prisma.refreshToken.findMany({
      where: { session: { userId: user.id } },
    });
    expect(tokensInDb).toHaveLength(1);
    expect(tokensInDb[0]?.tokenHash).not.toBe(tokens.refreshToken);
  });

  it('refuses a phone number already registered, whatever its format', async () => {
    const { phone } = await registered();
    // Same number, written in national format: "+2290197..." → "0197...".
    // Said at the first step, before any code is sent.
    const { codeResponse } = await register({ phone: phone.slice(4) });
    expect(codeResponse.statusCode).toBe(409);
    expect(codeResponse.json()).toMatchObject({ code: 'PHONE_ALREADY_REGISTERED' });
  });

  it('reports invalid fields', async () => {
    const { response } = await register({ phone: '123', password: 'court', lastName: ' ' });
    expect(response.statusCode).toBe(400);
    const paths = response.json<{ errors: { path: string }[] }>().errors.map((e) => e.path);
    // A weak password breaks several rules, each reported on the same field.
    expect([...new Set(paths)].sort()).toEqual(['body.lastName', 'body.password', 'body.phone']);
  });

  it('emails a code, then creates the account with its address confirmed', async () => {
    const phone = uniquePhone();
    const email = `${phone.slice(1)}@cauri.test`;
    const { response } = await register({ phone, email: ` ${email.toUpperCase()} ` });
    expect(response.statusCode).toBe(201);
    const sent = ctx.mailer.sent.at(-1);
    expect(sent?.to).toBe(email);
    expect(sent?.subject).toContain('créer votre compte');
    expect(authResponseSchema.parse(response.json()).user.email).toBe(email);
    const stored = await ctx.prisma.user.findUniqueOrThrow({ where: { phone } });
    expect(stored.emailVerifiedAt).not.toBeNull();
  });

  it('refuses an address already used, at the first step', async () => {
    const { email } = await registered();
    const { codeResponse, response } = await register({ email });
    expect(codeResponse.statusCode).toBe(409);
    expect(codeResponse.json()).toMatchObject({ code: 'EMAIL_ALREADY_USED' });
    expect(response.statusCode).toBe(422);
  });

  it('creates nothing with a wrong code, and stops after 5 wrong codes', async () => {
    const phone = uniquePhone();
    const email = `${phone.slice(1)}@cauri.test`;
    const body = { phone, email, password: PASSWORD, firstName: 'Ayi', lastName: 'Kpodo' };
    await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/code',
      payload: { phone, email, firstName: 'Ayi' },
    });
    const code = ctx.mailer.lastCode(email) ?? '';
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    const attempt = (value: string) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { ...body, code: value },
      });
    for (let index = 0; index < 5; index++) {
      const response = await attempt(wrong);
      expect(response.statusCode).toBe(422);
      expect(response.json()).toMatchObject({ code: 'EMAIL_CODE_INVALID' });
    }
    expect(await ctx.prisma.user.count({ where: { phone } })).toBe(0);
    // Even the right code no longer works: a new one must be asked for.
    expect((await attempt(code)).statusCode).toBe(422);
  });

  it('accepts a code only for the address it was sent to, and before it expires', async () => {
    const first = await register({});
    expect(first.response.statusCode).toBe(201);
    const phone = uniquePhone();
    const email = `${phone.slice(1)}@cauri.test`;
    await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register/code',
      payload: { phone, email, firstName: 'Ayi' },
    });
    const code = ctx.mailer.lastCode(email) ?? '';
    const other = `autre-${email}`;
    const body = { phone, password: PASSWORD, firstName: 'Ayi', lastName: 'Kpodo', code };
    const elsewhere = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { ...body, email: other },
    });
    expect(elsewhere.statusCode).toBe(422);
    advance(16 * MINUTE);
    const late = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { ...body, email },
    });
    expect(late.statusCode).toBe(422);
  });

  it('sends at most 3 codes per address and hour', async () => {
    const phone = uniquePhone();
    const email = `${phone.slice(1)}@cauri.test`;
    const ask = () =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register/code',
        payload: { phone, email, firstName: 'Ayi' },
      });
    for (let index = 0; index < 3; index++) expect((await ask()).statusCode).toBe(202);
    const fourth = await ask();
    expect(fourth.statusCode).toBe(429);
    expect(fourth.json()).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('refuses a password without an uppercase letter, a lowercase letter and a digit', async () => {
    for (const password of ['motdepasse-1', 'MOTDEPASSE-1', 'Motdepasse-sans', 'Court1']) {
      const { response } = await register({ password });
      expect(response.statusCode).toBe(400);
    }
    const { response } = await register({ password: 'Motdepasse-1' });
    expect(response.statusCode).toBe(201);
  });
});

describe('login', () => {
  it('signs in with the right password', async () => {
    const { phone, user } = await registered();
    const response = await login(phone);
    expect(response.statusCode).toBe(200);
    expect(authResponseSchema.parse(response.json()).user.id).toBe(user.id);
  });

  it('signs in with the email address too, whatever its case', async () => {
    const { email, user } = await registered();
    const response = await login(` ${email.toUpperCase()} `);
    expect(response.statusCode).toBe(200);
    expect(authResponseSchema.parse(response.json()).user.id).toBe(user.id);
    const unknown = await login(`inconnu-${email}`);
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('refuses what is neither a phone number nor an email address', async () => {
    for (const identifier of ['123', 'awa@', 'pas un numéro']) {
      expect((await login(identifier)).statusCode).toBe(400);
    }
  });

  it('counts failures per account, whether the number or the address is typed', async () => {
    const { phone, email } = await registered();
    for (let attempt = 0; attempt < 5; attempt++) {
      const identifier = attempt % 2 === 0 ? phone : email;
      expect((await login(identifier, 'mauvais-mot-de-passe')).statusCode).toBe(401);
    }
    expect((await login(email)).statusCode).toBe(429);
    expect((await login(phone)).statusCode).toBe(429);
    advance(16 * MINUTE);
  });

  it('gives the same answer for a wrong password and an unknown phone', async () => {
    const { phone } = await registered();
    const wrongPassword = await login(phone, 'mauvais-mot-de-passe');
    const unknownPhone = await login(uniquePhone());
    for (const response of [wrongPassword, unknownPhone]) {
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
    }
  });

  it('blocks a phone number after 5 failures, even with the right password', async () => {
    const { phone } = await registered();
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await login(phone, 'mauvais-mot-de-passe')).statusCode).toBe(401);
    }
    const blocked = await login(phone);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ code: 'RATE_LIMITED' });

    advance(16 * MINUTE);
    expect((await login(phone)).statusCode).toBe(200);
  });

  it('gives mobile sessions a longer lifetime', async () => {
    const { phone } = await registered();
    const body = authResponseSchema.parse(
      (await login(phone, PASSWORD, { clientType: 'MOBILE' })).json(),
    );
    const lifetime = Date.parse(body.tokens.refreshTokenExpiresAt) - clock.now().getTime();
    expect(lifetime).toBe(90 * DAY);
  });
});

describe('access tokens', () => {
  it('requires a bearer token', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/v1/me' });
    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toContain('Bearer');
    expect(response.json()).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('rejects a forged token', async () => {
    const response = await me('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged');
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'INVALID_TOKEN' });
  });

  it('expires after 15 minutes', async () => {
    const { tokens } = await registered();
    advance(14 * MINUTE);
    expect((await me(tokens.accessToken)).statusCode).toBe(200);
    advance(2 * MINUTE);
    const response = await me(tokens.accessToken);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'TOKEN_EXPIRED' });
  });
});

describe('refresh token rotation', () => {
  it('issues a new pair and invalidates nothing else', async () => {
    const { tokens } = await registered();
    const response = await refresh(tokens.refreshToken);
    expect(response.statusCode).toBe(200);
    const next = tokenPairSchema.parse(response.json());
    expect(next.refreshToken).not.toBe(tokens.refreshToken);
    expect((await me(next.accessToken)).statusCode).toBe(200);
  });

  it('tolerates a concurrent reuse within the grace delay', async () => {
    const { tokens } = await registered();
    const [first, second] = await Promise.all([
      refresh(tokens.refreshToken),
      refresh(tokens.refreshToken),
    ]);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
  });

  it('treats a late reuse as theft and revokes the whole session', async () => {
    const { tokens } = await registered();
    const next = tokenPairSchema.parse((await refresh(tokens.refreshToken)).json());

    advance(MINUTE);
    const replay = await refresh(tokens.refreshToken);
    expect(replay.statusCode).toBe(401);
    expect(replay.json()).toMatchObject({ code: 'SESSION_REVOKED' });

    // The legitimate holder is signed out too: the attacker gains nothing.
    expect((await refresh(next.refreshToken)).json()).toMatchObject({ code: 'SESSION_REVOKED' });
    expect((await me(next.accessToken)).json()).toMatchObject({ code: 'SESSION_REVOKED' });
  });

  it('rejects unknown tokens', async () => {
    const response = await refresh('not-a-real-token');
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'INVALID_TOKEN' });
  });

  it('slides the session expiry on each refresh, and expires when idle', async () => {
    const { tokens } = await registered();
    advance(20 * DAY);
    const renewed = tokenPairSchema.parse((await refresh(tokens.refreshToken)).json());
    expect(Date.parse(renewed.refreshTokenExpiresAt) - clock.now().getTime()).toBe(30 * DAY);

    advance(31 * DAY);
    const expired = await refresh(renewed.refreshToken);
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toMatchObject({ code: 'TOKEN_EXPIRED' });
  });
});

describe('logout', () => {
  it('closes the session for both tokens', async () => {
    const { tokens } = await registered();
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      payload: { refreshToken: tokens.refreshToken },
    });
    expect(response.statusCode).toBe(204);
    expect((await refresh(tokens.refreshToken)).json()).toMatchObject({ code: 'SESSION_REVOKED' });
    expect((await me(tokens.accessToken)).json()).toMatchObject({ code: 'SESSION_REVOKED' });
  });

  it('is idempotent', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      payload: { refreshToken: 'unknown' },
    });
    expect(response.statusCode).toBe(204);
  });
});

describe('profile and password', () => {
  const authed = (method: 'PATCH' | 'POST', url: string, token: string, payload: object) =>
    ctx.app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

  it('updates one name at a time, and the display name follows', async () => {
    const { tokens } = await registered();
    const first = await authed('PATCH', '/api/v1/me', tokens.accessToken, {
      firstName: ' Chantal  Ayélé ',
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      firstName: 'Chantal Ayélé',
      lastName: 'Dossou',
      displayName: 'Chantal Ayélé Dossou',
    });
    const last = await authed('PATCH', '/api/v1/me', tokens.accessToken, { lastName: 'Hounsou' });
    expect(last.json()).toMatchObject({ displayName: 'Chantal Ayélé Hounsou' });
    const empty = await authed('PATCH', '/api/v1/me', tokens.accessToken, {});
    expect(empty.statusCode).toBe(400);
  });

  it('refuses a wrong current password', async () => {
    const { tokens } = await registered();
    const response = await authed('POST', '/api/v1/me/password', tokens.accessToken, {
      currentPassword: 'pas-le-bon',
      newPassword: 'Nouveau-mot-de-passe1',
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('changes the password and signs out every other device', async () => {
    const { phone, tokens: laptop } = await registered();
    const phoneSession = authResponseSchema.parse((await login(phone)).json()).tokens;

    const response = await authed('POST', '/api/v1/me/password', laptop.accessToken, {
      currentPassword: PASSWORD,
      newPassword: 'Nouveau-mot-de-passe1',
    });
    expect(response.statusCode).toBe(204);

    expect((await me(laptop.accessToken)).statusCode).toBe(200);
    expect((await me(phoneSession.accessToken)).json()).toMatchObject({ code: 'SESSION_REVOKED' });
    expect((await login(phone)).statusCode).toBe(401);
    expect((await login(phone, 'Nouveau-mot-de-passe1')).statusCode).toBe(200);
  });

  it('changes the login phone number after checking the password', async () => {
    const { phone, tokens } = await registered();
    const { phone: taken } = await registered();
    const newPhone = uniquePhone();

    const wrong = await authed('POST', '/api/v1/me/phone', tokens.accessToken, {
      phone: newPhone,
      currentPassword: 'pas-le-bon',
    });
    expect(wrong.json()).toMatchObject({ code: 'INVALID_CREDENTIALS' });

    const conflict = await authed('POST', '/api/v1/me/phone', tokens.accessToken, {
      phone: taken,
      currentPassword: PASSWORD,
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ code: 'PHONE_ALREADY_REGISTERED' });

    const invalid = await authed('POST', '/api/v1/me/phone', tokens.accessToken, {
      phone: '12',
      currentPassword: PASSWORD,
    });
    expect(invalid.statusCode).toBe(400);

    const same = await authed('POST', '/api/v1/me/phone', tokens.accessToken, {
      phone,
      currentPassword: PASSWORD,
    });
    expect(same.statusCode).toBe(200);

    const changed = await authed('POST', '/api/v1/me/phone', tokens.accessToken, {
      phone: newPhone,
      currentPassword: PASSWORD,
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json()).toMatchObject({ phoneVerified: false });
    expect((await login(phone)).statusCode).toBe(401);
    expect((await login(newPhone)).statusCode).toBe(200);
  });
});

describe('per-IP rate limit', () => {
  it('limits credential endpoints per client IP', async () => {
    const limited = await createTestContext({ clock, authRateLimitPerMinute: 2 });
    try {
      const attempt = () =>
        limited.app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { identifier: uniquePhone(), password: 'x' },
        });
      expect((await attempt()).statusCode).toBe(401);
      expect((await attempt()).statusCode).toBe(401);
      const third = await attempt();
      expect(third.statusCode).toBe(429);
      expect(third.json()).toMatchObject({ code: 'RATE_LIMITED' });
    } finally {
      await limited.close();
    }
  });
});
