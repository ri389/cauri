import { randomInt } from 'node:crypto';
import {
  fullName,
  RESET_CODE_LENGTH,
  type ClientType,
  type TokenPair,
  type User as UserDto,
} from '@cauri/contracts';
import type { PrismaClient } from '../../db/prisma.js';
import { Prisma, type User } from '../../generated/prisma/client.js';
import { ApiError } from '../../lib/api-error.js';
import type { Clock } from '../../lib/clock.js';
import type { LoginThrottle } from './login-throttle.js';
import type { PasswordHasher } from './passwords.js';
import type { FastifyBaseLogger } from 'fastify';
import type { Mailer } from './mailer.js';
import {
  emailChangedEmail,
  emailConfirmationEmail,
  passwordResetEmail,
  signupEmail,
} from './emails.js';
import {
  generateRefreshToken,
  hashToken,
  REFRESH_REUSE_GRACE_MS,
  sessionExpiry,
  type AccessTokenClaims,
  type AccessTokens,
} from './tokens.js';

export interface AuthDependencies {
  prisma: PrismaClient;
  clock: Clock;
  accessTokens: AccessTokens;
  hasher: PasswordHasher;
  throttle: LoginThrottle;
  mailer: Mailer;
  logger: FastifyBaseLogger;
  /** Address of the web app, for the links in emails. */
  appUrl: string;
}

/** A one-time code (password reset, email confirmation) lives 15 minutes and survives 5 wrong guesses. */
export const RESET_CODE_TTL_MS = 15 * 60_000;
export const RESET_CODE_MAX_ATTEMPTS = 5;
/** At most this many codes of each kind per account per hour (sending quota, harassment). */
export const RESET_CODES_PER_HOUR = 3;
const HOUR_MS = 60 * 60_000;

/** What other members see in place of a deleted account's name. */
export const DELETED_ACCOUNT_NAME = 'Compte supprimé';

/** Tontine statuses that still need every member: an account in one cannot be deleted. */
const UNFINISHED_TONTINE_STATUSES = ['DRAFT', 'MEMBERS_LOCKED', 'ACTIVE'] as const;

const hashResetCode = (userId: string, code: string) => hashToken(`${userId}:${code}`);
const hashEmailCode = (userId: string, email: string, code: string) =>
  hashToken(`${userId}:${email}:${code}`);
const hashSignupCode = (email: string, code: string) => hashToken(`signup:${email}:${code}`);

const newCode = () =>
  String(randomInt(0, 10 ** RESET_CODE_LENGTH)).padStart(RESET_CODE_LENGTH, '0');

const CODE_VALID_MINUTES = RESET_CODE_TTL_MS / 60_000;

/** How a person names their account: their phone number or their confirmed address. */
export interface AccountIdentifier {
  kind: 'phone' | 'email';
  value: string;
}

const accountWhere = ({ kind, value }: AccountIdentifier) =>
  kind === 'email' ? { email: value } : { phone: value };

const emailNotSent = () =>
  new ApiError(503, 'EMAIL_NOT_SENT', 'The email could not be sent, try again later');

export interface SessionMeta {
  userAgent?: string | undefined;
}

export interface AuthResult {
  user: UserDto;
  tokens: TokenPair;
}

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    // Deleted accounts never sign in, so they are never returned here.
    phone: user.phone ?? '',
    firstName: user.firstName,
    lastName: user.lastName,
    displayName: user.displayName,
    phoneVerified: user.phoneVerifiedAt !== null,
    email: user.email,
    avatarUpdatedAt: user.avatarUpdatedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

const phoneTaken = () =>
  new ApiError(409, 'PHONE_ALREADY_REGISTERED', 'This phone number is already registered');

const emailTaken = () =>
  new ApiError(409, 'EMAIL_ALREADY_USED', 'This email address belongs to another account');

const sessionRevoked = () => new ApiError(401, 'SESSION_REVOKED', 'Session revoked');
const invalidToken = () => new ApiError(401, 'INVALID_TOKEN', 'Invalid token');

/**
 * Accounts and sessions. One session per device; each session holds a family
 * of single-use refresh tokens. Reusing a consumed refresh token (outside a
 * short grace delay) is treated as theft and revokes the whole session.
 */
export class AuthService {
  /** Verified when the phone is unknown, so timing does not reveal registered numbers. */
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly deps: AuthDependencies) {}

  /**
   * Sign-up, step 1: the number and the address must be free; a code goes to
   * the address. At most {@link RESET_CODES_PER_HOUR} codes per address and hour.
   */
  async requestSignupCode(input: {
    phone: string;
    email: string;
    firstName: string;
  }): Promise<void> {
    const { prisma, clock, mailer, logger, appUrl } = this.deps;
    const now = clock.now();
    const [phoneOwner, emailOwner] = await Promise.all([
      prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } }),
      prisma.user.findUnique({ where: { email: input.email }, select: { id: true } }),
    ]);
    if (phoneOwner) throw phoneTaken();
    if (emailOwner) throw emailTaken();
    const recent = await prisma.signupCode.count({
      where: { email: input.email, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
    });
    if (recent >= RESET_CODES_PER_HOUR) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many codes requested, try again later');
    }

    const code = newCode();
    await prisma.$transaction([
      // Only the latest code is valid.
      prisma.signupCode.updateMany({
        where: { email: input.email, usedAt: null },
        data: { usedAt: now },
      }),
      prisma.signupCode.create({
        data: {
          email: input.email,
          codeHash: hashSignupCode(input.email, code),
          createdAt: now,
          expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
        },
      }),
    ]);
    try {
      await mailer.send({
        to: input.email,
        ...signupEmail({
          firstName: input.firstName,
          code,
          validMinutes: CODE_VALID_MINUTES,
          appUrl,
        }),
      });
    } catch (error) {
      logger.error({ err: error }, 'Sign-up code not sent');
      throw emailNotSent();
    }
  }

  /** Sign-up, step 2: creates the account, its address confirmed by the code, and opens a session. */
  async register(
    input: {
      phone: string;
      email: string;
      code: string;
      password: string;
      firstName: string;
      lastName: string;
      clientType: ClientType;
    },
    meta: SessionMeta,
  ): Promise<AuthResult> {
    const { prisma, clock, hasher } = this.deps;
    const now = clock.now();
    const invalidCode = () =>
      new ApiError(422, 'EMAIL_CODE_INVALID', 'The confirmation code is wrong or expired');
    const latest = await prisma.signupCode.findFirst({
      where: { email: input.email, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest || latest.expiresAt <= now || latest.attempts >= RESET_CODE_MAX_ATTEMPTS) {
      throw invalidCode();
    }
    if (latest.codeHash !== hashSignupCode(input.email, input.code)) {
      await prisma.signupCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw invalidCode();
    }

    const passwordHash = await hasher.hash(input.password);
    let user: User;
    try {
      user = await prisma.$transaction(async (tx) => {
        const consumed = await tx.signupCode.updateMany({
          where: { id: latest.id, usedAt: null },
          data: { usedAt: now },
        });
        if (consumed.count === 0) throw invalidCode();
        return tx.user.create({
          data: {
            phone: input.phone,
            email: input.email,
            emailVerifiedAt: now,
            firstName: input.firstName,
            lastName: input.lastName,
            displayName: fullName(input.firstName, input.lastName),
            passwordHash,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Taken between the two steps: say which one.
        const phoneOwner = await prisma.user.findUnique({
          where: { phone: input.phone },
          select: { id: true },
        });
        throw phoneOwner ? phoneTaken() : emailTaken();
      }
      throw error;
    }
    const tokens = await this.openSession(user.id, input.clientType, meta);
    return { user: toUserDto(user), tokens };
  }

  /** Signs in with the phone number or the confirmed email address, and the password. */
  async login(
    input: {
      identifier: AccountIdentifier;
      password: string;
      clientType: ClientType;
    },
    meta: SessionMeta,
  ): Promise<AuthResult> {
    const { throttle, hasher, prisma } = this.deps;
    const { kind, value } = input.identifier;
    const user = await prisma.user.findUnique({ where: accountWhere(input.identifier) });
    // Failures count per account, whichever identifier is typed.
    const key = user ? `user:${user.id}` : `${kind}:${value}`;
    if (throttle.isBlocked(key)) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many failed attempts for this account');
    }
    const valid = user?.passwordHash
      ? await hasher.verify(user.passwordHash, input.password)
      : await hasher.verify(await this.getDummyHash(), input.password).then(() => false);
    if (!user || !valid) {
      throttle.recordFailure(key);
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
    }
    throttle.reset(key);
    const tokens = await this.openSession(user.id, input.clientType, meta);
    return { user: toUserDto(user), tokens };
  }

  /** Exchanges a refresh token for a new pair (rotation, sliding expiry). */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const { prisma, clock } = this.deps;
    const now = clock.now();
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { session: true },
    });
    if (!stored) throw invalidToken();
    const { session } = stored;
    if (session.revokedAt) throw sessionRevoked();
    if (stored.expiresAt <= now || session.expiresAt <= now) {
      throw new ApiError(401, 'TOKEN_EXPIRED', 'Session expired');
    }

    // Consume the token atomically: only one concurrent request can win.
    const consumed = await prisma.refreshToken.updateMany({
      where: { id: stored.id, usedAt: null },
      data: { usedAt: now },
    });
    if (consumed.count === 0) {
      const usedAt = stored.usedAt ?? now;
      if (now.getTime() - usedAt.getTime() > REFRESH_REUSE_GRACE_MS) {
        await prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: now, revokedReason: 'TOKEN_REUSE' },
        });
        throw sessionRevoked();
      }
    }
    return this.issueTokens(session.id, session.userId, sessionExpiry(session.clientType, now));
  }

  /** Revokes the session of a refresh token. Unknown tokens are ignored (idempotent). */
  async logout(refreshToken: string): Promise<void> {
    const stored = await this.deps.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      select: { sessionId: true },
    });
    if (!stored) return;
    await this.deps.prisma.session.updateMany({
      where: { id: stored.sessionId, revokedAt: null },
      data: { revokedAt: this.deps.clock.now(), revokedReason: 'LOGOUT' },
    });
  }

  /** Checks an access token and that its session is still alive. */
  async authenticate(accessToken: string): Promise<AccessTokenClaims> {
    const claims = await this.deps.accessTokens.verify(accessToken);
    const session = await this.deps.prisma.session.findUnique({
      where: { id: claims.sessionId },
      select: { userId: true, revokedAt: true, expiresAt: true },
    });
    if (session?.userId !== claims.userId) throw invalidToken();
    if (session.revokedAt) throw sessionRevoked();
    if (session.expiresAt <= this.deps.clock.now()) {
      throw new ApiError(401, 'TOKEN_EXPIRED', 'Session expired');
    }
    return claims;
  }

  async getUser(userId: string): Promise<UserDto> {
    const user = await this.deps.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return toUserDto(user);
  }

  /** Updates the given names; the display name follows. */
  async updateProfile(
    userId: string,
    input: { firstName?: string; lastName?: string },
  ): Promise<UserDto> {
    return this.deps.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const firstName = input.firstName ?? current.firstName;
      const lastName = input.lastName ?? current.lastName;
      const user = await tx.user.update({
        where: { id: userId },
        data: { firstName, lastName, displayName: fullName(firstName, lastName) },
      });
      return toUserDto(user);
    });
  }

  /**
   * Changes the login phone number, after checking the password. Not verified
   * by SMS yet (like sign-up): the number is marked unverified again.
   */
  async changePhone(
    userId: string,
    input: { phone: string; currentPassword: string },
  ): Promise<UserDto> {
    const user = await this.verifyPassword(userId, input.currentPassword);
    if (user.phone === input.phone) return toUserDto(user);
    try {
      const updated = await this.deps.prisma.user.update({
        where: { id: userId },
        data: { phone: input.phone, phoneVerifiedAt: null },
      });
      return toUserDto(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw phoneTaken();
      }
      throw error;
    }
  }

  private async verifyPassword(userId: string, password: string): Promise<User> {
    const user = await this.deps.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const valid = user.passwordHash
      ? await this.deps.hasher.verify(user.passwordHash, password)
      : false;
    if (!valid) {
      throw new ApiError(422, 'INVALID_CREDENTIALS', 'The current password is incorrect');
    }
    return user;
  }

  /** Changes the password and signs out every other device. */
  async changePassword(
    auth: AccessTokenClaims,
    input: { currentPassword: string; newPassword: string },
  ): Promise<void> {
    const { prisma, hasher, clock } = this.deps;
    const user = await this.verifyPassword(auth.userId, input.currentPassword);
    const passwordHash = await hasher.hash(input.newPassword);
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      prisma.session.updateMany({
        where: { userId: user.id, id: { not: auth.sessionId }, revokedAt: null },
        data: { revokedAt: clock.now(), revokedReason: 'PASSWORD_CHANGED' },
      }),
    ]);
  }

  /**
   * Sends a one-time code (OTP) to the confirmed email address of the account
   * found by its address or number. Answers the same way whether the account
   * exists (with an address) or not, and stays silent past the hourly limit or
   * when the email fails, so it reveals nothing about registered accounts.
   */
  async requestPasswordReset(identifier: AccountIdentifier): Promise<void> {
    const { prisma, clock, mailer, logger, appUrl } = this.deps;
    const now = clock.now();
    const user = await prisma.user.findUnique({
      where: accountWhere(identifier),
      select: { id: true, email: true, firstName: true },
    });
    if (!user?.email) return;
    const recent = await prisma.passwordResetCode.count({
      where: { userId: user.id, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
    });
    if (recent >= RESET_CODES_PER_HOUR) return;

    const code = newCode();
    await prisma.$transaction([
      // Only the latest code is valid.
      prisma.passwordResetCode.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      }),
      prisma.passwordResetCode.create({
        data: {
          userId: user.id,
          codeHash: hashResetCode(user.id, code),
          createdAt: now,
          expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
        },
      }),
    ]);
    try {
      await mailer.send({
        to: user.email,
        ...passwordResetEmail({
          firstName: user.firstName,
          code,
          email: user.email,
          validMinutes: CODE_VALID_MINUTES,
          appUrl,
        }),
      });
    } catch (error) {
      logger.error({ err: error }, 'Password reset email not sent');
    }
  }

  /**
   * Sets a new password with the code received by email, closes every session
   * (a thief signed in elsewhere is thrown out) and opens a new one.
   */
  async resetPassword(
    input: {
      identifier: AccountIdentifier;
      code: string;
      newPassword: string;
      clientType: ClientType;
    },
    meta: SessionMeta,
  ): Promise<AuthResult> {
    const { prisma, clock, hasher, throttle } = this.deps;
    const now = clock.now();
    const invalidCode = () =>
      new ApiError(422, 'RESET_CODE_INVALID', 'The reset code is wrong or expired');

    const user = await prisma.user.findUnique({ where: accountWhere(input.identifier) });
    if (!user) throw invalidCode();
    const latest = await prisma.passwordResetCode.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest || latest.expiresAt <= now || latest.attempts >= RESET_CODE_MAX_ATTEMPTS) {
      throw invalidCode();
    }
    if (latest.codeHash !== hashResetCode(user.id, input.code)) {
      await prisma.passwordResetCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw invalidCode();
    }

    const passwordHash = await hasher.hash(input.newPassword);
    const updated = await prisma.$transaction(async (tx) => {
      // Consumed once: two concurrent requests with the same code cannot both win.
      const consumed = await tx.passwordResetCode.updateMany({
        where: { id: latest.id, usedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count === 0) throw invalidCode();
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'PASSWORD_RESET' },
      });
      return tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    });
    // The new password works at once, even after failed sign-ins.
    throttle.reset(`user:${user.id}`);
    const tokens = await this.openSession(user.id, input.clientType, meta);
    return { user: toUserDto(updated), tokens };
  }

  /**
   * First step of adding or changing the email address: checks the password
   * and sends a code to the new address. Nothing changes on the account until
   * the code comes back ({@link confirmEmail}).
   */
  async requestEmailChange(
    userId: string,
    input: { email: string; currentPassword: string },
  ): Promise<void> {
    const { prisma, clock, mailer, logger, appUrl } = this.deps;
    const user = await this.verifyPassword(userId, input.currentPassword);
    const now = clock.now();
    const owner = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (owner && owner.id !== userId) throw emailTaken();
    const recent = await prisma.emailVerificationCode.count({
      where: { userId, createdAt: { gt: new Date(now.getTime() - HOUR_MS) } },
    });
    if (recent >= RESET_CODES_PER_HOUR) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many codes requested, try again later');
    }

    const code = newCode();
    await prisma.$transaction([
      prisma.emailVerificationCode.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      }),
      prisma.emailVerificationCode.create({
        data: {
          userId,
          email: input.email,
          codeHash: hashEmailCode(userId, input.email, code),
          createdAt: now,
          expiresAt: new Date(now.getTime() + RESET_CODE_TTL_MS),
        },
      }),
    ]);
    try {
      await mailer.send({
        to: input.email,
        ...emailConfirmationEmail({
          firstName: user.firstName,
          code,
          email: input.email,
          validMinutes: CODE_VALID_MINUTES,
          appUrl,
        }),
      });
    } catch (error) {
      logger.error({ err: error }, 'Email confirmation code not sent');
      throw emailNotSent();
    }
  }

  /** Second step: the code received at the new address saves it on the account. */
  async confirmEmail(userId: string, code: string): Promise<UserDto> {
    const { prisma, clock, mailer, logger, appUrl } = this.deps;
    const now = clock.now();
    const invalidCode = () =>
      new ApiError(422, 'EMAIL_CODE_INVALID', 'The confirmation code is wrong or expired');
    const latest = await prisma.emailVerificationCode.findFirst({
      where: { userId, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest || latest.expiresAt <= now || latest.attempts >= RESET_CODE_MAX_ATTEMPTS) {
      throw invalidCode();
    }
    if (latest.codeHash !== hashEmailCode(userId, latest.email, code)) {
      await prisma.emailVerificationCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw invalidCode();
    }

    let previous: string | null;
    let updated: User;
    try {
      [previous, updated] = await prisma.$transaction(async (tx) => {
        const consumed = await tx.emailVerificationCode.updateMany({
          where: { id: latest.id, usedAt: null },
          data: { usedAt: now },
        });
        if (consumed.count === 0) throw invalidCode();
        const before = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: { email: true },
        });
        const after = await tx.user.update({
          where: { id: userId },
          data: { email: latest.email, emailVerifiedAt: now },
        });
        return [before.email, after] as const;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw emailTaken();
      }
      throw error;
    }

    if (previous !== null && previous !== updated.email) {
      // The old address learns of the change: a stolen account would show here.
      await mailer
        .send({
          to: previous,
          ...emailChangedEmail({
            firstName: updated.firstName,
            newEmail: updated.email ?? '',
            appUrl,
          }),
        })
        .catch((error: unknown) => {
          logger.error({ err: error }, 'Email change notice not sent');
        });
    }
    return toUserDto(updated);
  }

  /**
   * Deletes the account: personal data (names, phone, email, photo,
   * password, sessions) is erased, and the row stays as "Compte supprimé" so past
   * payments and the append-only audit log still add up. Refused while the
   * person belongs to a tontine that is not over.
   */
  async deleteAccount(userId: string, currentPassword: string): Promise<void> {
    await this.verifyPassword(userId, currentPassword);
    const { prisma, clock } = this.deps;
    await prisma.$transaction(async (tx) => {
      const unfinished = await tx.membership.count({
        where: {
          userId,
          status: 'ACTIVE',
          tontine: { status: { in: [...UNFINISHED_TONTINE_STATUSES] } },
        },
      });
      if (unfinished > 0) {
        throw new ApiError(
          409,
          'ACCOUNT_HAS_ACTIVE_TONTINES',
          'The account still belongs to a tontine that is not over',
        );
      }
      await tx.userAvatar.deleteMany({ where: { userId } });
      await tx.passwordResetCode.deleteMany({ where: { userId } });
      await tx.emailVerificationCode.deleteMany({ where: { userId } });
      await tx.idempotencyRecord.deleteMany({ where: { userId } });
      // Sessions hold device details (user agent): removed, not just revoked.
      await tx.session.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: {
          phone: null,
          phoneVerifiedAt: null,
          email: null,
          emailVerifiedAt: null,
          passwordHash: null,
          firstName: '',
          lastName: '',
          displayName: DELETED_ACCOUNT_NAME,
          avatarUpdatedAt: null,
          deletedAt: clock.now(),
        },
      });
    });
  }

  private async openSession(
    userId: string,
    clientType: ClientType,
    meta: SessionMeta,
  ): Promise<TokenPair> {
    const expiresAt = sessionExpiry(clientType, this.deps.clock.now());
    const session = await this.deps.prisma.session.create({
      data: {
        userId,
        clientType,
        userAgent: meta.userAgent?.slice(0, 255) ?? null,
        expiresAt,
        lastUsedAt: this.deps.clock.now(),
        createdAt: this.deps.clock.now(),
      },
    });
    return this.issueTokens(session.id, userId, expiresAt);
  }

  private async issueTokens(
    sessionId: string,
    userId: string,
    expiresAt: Date,
  ): Promise<TokenPair> {
    const { prisma, clock, accessTokens } = this.deps;
    const now = clock.now();
    const refreshToken = generateRefreshToken();
    await prisma.$transaction([
      prisma.refreshToken.create({
        data: { sessionId, tokenHash: hashToken(refreshToken), expiresAt, createdAt: now },
      }),
      prisma.session.update({ where: { id: sessionId }, data: { expiresAt, lastUsedAt: now } }),
    ]);
    const access = await accessTokens.sign({ userId, sessionId });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken,
      refreshTokenExpiresAt: expiresAt.toISOString(),
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.deps.hasher.hash('cauri-timing-equalizer');
    return this.dummyHash;
  }
}
