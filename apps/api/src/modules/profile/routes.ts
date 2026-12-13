import { AVATAR_MAX_BYTES, AVATAR_MEDIA_TYPES, idSchema, userSchema } from '@cauri/contracts';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppContext } from '../../app.js';
import { authenticateWith, bearerSecurity, currentAuth } from '../../http/authenticate.js';
import { errorResponses } from '../../http/responses.js';
import { ApiError } from '../../lib/api-error.js';

const AVATAR_UPLOADS_PER_MINUTE = 10;

export const profileRoutes: FastifyPluginCallbackZod<AppContext> = (app, ctx, done) => {
  const { avatars } = ctx;
  const authenticate = authenticateWith(ctx.auth);

  // The upload body is the image itself; only this plugin accepts it.
  app.addContentTypeParser(
    [...AVATAR_MEDIA_TYPES],
    { parseAs: 'buffer', bodyLimit: AVATAR_MAX_BYTES },
    (_request, body, next) => {
      next(null, body);
    },
  );

  app.put(
    '/me/avatar',
    {
      onRequest: authenticate,
      config: { rateLimit: { max: AVATAR_UPLOADS_PER_MINUTE, timeWindow: '1 minute' } },
      schema: {
        tags: ['Auth'],
        summary: 'Set the profile photo',
        description:
          'The body is the image (JPEG, PNG or WebP, at most 5 MB). It is stored as a 256×256 WebP without metadata.',
        security: bearerSecurity,
        consumes: [...AVATAR_MEDIA_TYPES],
        response: { 200: userSchema, ...errorResponses(400, 401, 413, 415, 422, 429) },
      },
    },
    (request) => {
      if (!Buffer.isBuffer(request.body)) {
        throw new ApiError(415, 'INVALID_IMAGE', 'Send the image as the request body');
      }
      return avatars.save(currentAuth(request).userId, request.body);
    },
  );

  app.delete(
    '/me/avatar',
    {
      onRequest: authenticate,
      schema: {
        tags: ['Auth'],
        summary: 'Remove the profile photo',
        security: bearerSecurity,
        response: { 200: userSchema, ...errorResponses(401) },
      },
    },
    (request) => avatars.remove(currentAuth(request).userId),
  );

  app.get(
    '/users/:userId/avatar',
    {
      onRequest: authenticate,
      schema: {
        tags: ['Auth'],
        summary: 'Profile photo of a user (yourself, or someone sharing a tontine with you)',
        security: bearerSecurity,
        params: z.object({ userId: idSchema }),
        produces: ['image/webp'],
        response: {
          // Buffers skip serialization: these entries only document the route.
          200: z.unknown().meta({ description: 'The photo (image/webp)' }),
          304: z.undefined(),
          ...errorResponses(401, 404),
        },
      },
    },
    async (request, reply) => {
      const avatar = await avatars.read(currentAuth(request).userId, request.params.userId);
      const etag = `"${avatar.updatedAt.getTime().toString(36)}"`;
      void reply
        .header('etag', etag)
        // Clients version the URL with `avatarUpdatedAt`; revalidate otherwise.
        .header('cache-control', 'private, max-age=86400')
        .header('vary', 'authorization');
      if (request.headers['if-none-match'] === etag) return reply.status(304).send();
      return reply.type('image/webp').send(Buffer.from(avatar.data));
    },
  );

  done();
};
