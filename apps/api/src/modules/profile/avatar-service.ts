import type { User as UserDto } from '@cauri/contracts';
import type { PrismaClient } from '../../db/prisma.js';
import { notFound } from '../../lib/api-error.js';
import type { Clock } from '../../lib/clock.js';
import { toUserDto } from '../auth/auth-service.js';
import { encodeAvatar } from './avatar-image.js';

export interface AvatarDependencies {
  prisma: PrismaClient;
  clock: Clock;
}

export interface StoredAvatar {
  data: Uint8Array;
  updatedAt: Date;
}

/** Profile photos, stored in the database next to the account they belong to. */
export class AvatarService {
  constructor(private readonly deps: AvatarDependencies) {}

  async save(userId: string, upload: Uint8Array): Promise<UserDto> {
    const data = new Uint8Array(await encodeAvatar(upload));
    const updatedAt = this.deps.clock.now();
    const user = await this.deps.prisma.$transaction(async (tx) => {
      await tx.userAvatar.upsert({
        where: { userId },
        create: { userId, data, updatedAt },
        update: { data, updatedAt },
      });
      return tx.user.update({ where: { id: userId }, data: { avatarUpdatedAt: updatedAt } });
    });
    return toUserDto(user);
  }

  async remove(userId: string): Promise<UserDto> {
    const user = await this.deps.prisma.$transaction(async (tx) => {
      await tx.userAvatar.deleteMany({ where: { userId } });
      return tx.user.update({ where: { id: userId }, data: { avatarUpdatedAt: null } });
    });
    return toUserDto(user);
  }

  /**
   * A photo is visible to its owner and to the people who share a tontine
   * with them. Anyone else gets the same 404 as for a user without a photo.
   */
  async read(viewerId: string, userId: string): Promise<StoredAvatar> {
    if (viewerId !== userId) {
      const shared = await this.deps.prisma.membership.findFirst({
        where: { userId, tontine: { memberships: { some: { userId: viewerId } } } },
        select: { id: true },
      });
      if (!shared) throw notFound('Avatar');
    }
    const avatar = await this.deps.prisma.userAvatar.findUnique({
      where: { userId },
      select: { data: true, updatedAt: true },
    });
    if (!avatar) throw notFound('Avatar');
    return avatar;
  }
}
