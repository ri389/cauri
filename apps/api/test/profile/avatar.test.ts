import { memberListSchema, userSchema } from '@cauri/contracts';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fixedClock } from '../../src/lib/clock.js';
import { sniffImageType } from '../../src/modules/profile/avatar-image.js';
import {
  expectBody,
  expectStatus,
  signUp,
  tontineWithMembers,
  type TestUser,
} from '../factories.js';
import { createTestContext, type TestContext } from '../helpers.js';

const clock = fixedClock('2026-12-13T09:00:00Z');
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({ clock });
});

afterAll(async () => {
  await ctx.close();
});

/** A 640×480 photo with EXIF data, as a phone would send it. */
async function photo(format: 'jpeg' | 'png' | 'webp' = 'jpeg'): Promise<Buffer> {
  return sharp({ create: { width: 640, height: 480, channels: 3, background: '#0E4D64' } })
    .withExif({ IFD0: { Artist: 'Phone', ImageDescription: 'GPS here' } })
    .toFormat(format)
    .toBuffer();
}

function upload(user: TestUser, body: Buffer, contentType = 'image/jpeg') {
  return ctx.app.inject({
    method: 'PUT',
    url: '/api/v1/me/avatar',
    headers: { authorization: `Bearer ${user.token}`, 'content-type': contentType },
    payload: body,
  });
}

function download(viewer: TestUser, userId: string, headers: Record<string, string> = {}) {
  return ctx.app.inject({
    method: 'GET',
    url: `/api/v1/users/${userId}/avatar`,
    headers: { authorization: `Bearer ${viewer.token}`, ...headers },
  });
}

describe('profile photo', () => {
  it('is re-encoded as a 256×256 WebP without metadata', async () => {
    const user = await signUp(ctx, 'Photo Test');
    const me = expectBody(await upload(user, await photo()), 200, userSchema);
    expect(me.avatarUpdatedAt).toBe('2026-12-13T09:00:00.000Z');

    const response = await download(user, user.userId);
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/webp');
    const stored = await sharp(response.rawPayload).metadata();
    expect(stored).toMatchObject({ format: 'webp', width: 256, height: 256 });
    expect(stored.exif).toBeUndefined();

    // Unchanged photo: the browser can keep its copy.
    const etag = String(response.headers.etag);
    expectStatus(await download(user, user.userId, { 'if-none-match': etag }), 304);
  });

  it('accepts PNG and WebP, and rejects anything else', async () => {
    const user = await signUp(ctx);
    expectStatus(await upload(user, await photo('png'), 'image/png'), 200);
    expectStatus(await upload(user, await photo('webp'), 'image/webp'), 200);

    // A file that only claims to be a JPEG never reaches the decoder.
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const fake = expectStatus(await upload(user, svg), 422);
    expect(fake).toMatchObject({ code: 'INVALID_IMAGE' });
    // A truncated JPEG is caught by the decoder.
    const truncated = (await photo()).subarray(0, 200);
    expectStatus(await upload(user, truncated), 422);
    // Other content types are refused before reading the body.
    expectStatus(await upload(user, Buffer.from('GIF89a'), 'image/gif'), 415);
    expectStatus(await user.api.put('/me/avatar', { image: 'base64' }), 415);
  });

  it('is visible to the members of a shared tontine only', async () => {
    const { organizer, members } = await tontineWithMembers(ctx, 2);
    const member = members[0] as TestUser;
    const stranger = await signUp(ctx, 'Inconnu Test');
    await upload(member, await photo());

    expect((await download(organizer, member.userId)).statusCode).toBe(200);
    expectStatus(await download(stranger, member.userId), 404);
    // Without a photo: same answer, nothing to learn.
    expectStatus(await download(member, organizer.userId), 404);
  });

  it('appears in member lists, and can be removed', async () => {
    const { organizer, members, tontine } = await tontineWithMembers(ctx, 2);
    const member = members[0] as TestUser;
    await upload(member, await photo());

    const list = expectBody(
      await organizer.api.get(`/tontines/${tontine.id}/members`),
      200,
      memberListSchema,
    );
    const entry = list.items.find((m) => m.userId === member.userId);
    expect(entry?.avatarUpdatedAt).not.toBeNull();

    const me = expectBody(await member.api.delete('/me/avatar'), 200, userSchema);
    expect(me.avatarUpdatedAt).toBeNull();
    expectStatus(await download(member, member.userId), 404);
  });
});

describe('sniffImageType', () => {
  it('recognises the accepted formats from their first bytes', () => {
    expect(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'png',
    );
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp');
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0AVI '))).toBeNull();
    expect(sniffImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
