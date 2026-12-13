import { fullName, type ClientType, type TokenPair, type User as UserDto } from '@cauri/contracts';
import type { PrismaClient } from '../../db/prisma.js';
import { Prisma, type User } from '../../generated/prisma/client.js';
import { ApiError } from '../../lib/api-error.js';
import type { Clock } from '../../lib/clock.js';
import type { LoginThrottle } from './login-throttle.js';
import type { PasswordHasher } from './passwords.js';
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
}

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
    phone: user.phone,
    firstName: user.firstName,
    lastName: user.lastName,
    displayName: user.displayName,
    phoneVerified: user.phoneVerifiedAt !== null,
    avatarUpdatedAt: user.avatarUpdatedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

const phoneTaken = () =>
  new ApiError(409, 'PHONE_ALREADY_REGISTERED', 'This phone number is already registered');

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

  async register(
    input: {
      phone: string;
      password: string;
      firstName: string;
      lastName: string;
      clientType: ClientType;
    },
    meta: SessionMeta,
  ): Promise<AuthResult> {
    const passwordHash = await this.deps.hasher.hash(input.password);
    let user: User;
    try {
      user = await this.deps.prisma.user.create({
        data: {
          phone: input.phone,
          firstName: input.firstName,
          lastName: input.lastName,
          displayName: fullName(input.firstName, input.lastName),
          passwordHash,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw phoneTaken();
      }
      throw error;
    }
    const tokens = await this.openSession(user.id, input.clientType, meta);
    return { user: toUserDto(user), tokens };
  }

  async login(
    input: { phone: string; password: string; clientType: ClientType },
    meta: SessionMeta,
  ): Promise<AuthResult> {
    const { throttle, hasher, prisma } = this.deps;
    if (throttle.isBlocked(input.phone)) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many failed attempts for this phone number');
    }
    const user = await prisma.user.findUnique({ where: { phone: input.phone } });
    const valid = user?.passwordHash
      ? await hasher.verify(user.passwordHash, input.password)
      : await hasher.verify(await this.getDummyHash(), input.password).then(() => false);
    if (!user || !valid) {
      throttle.recordFailure(input.phone);
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid phone number or password');
    }
    throttle.reset(input.phone);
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
