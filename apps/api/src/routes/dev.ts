import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { DevOutbox } from '../modules/auth/mailer.js';

/**
 * Development only (never registered elsewhere): the last email sent to a
 * reserved address (…@cauri.test), so end-to-end tests can read a code
 * without a real mailbox.
 */
export const devRoutes: FastifyPluginCallbackZod<{ outbox: DevOutbox }> = (
  app,
  { outbox },
  done,
) => {
  app.get(
    '/dev/emails/latest',
    {
      schema: {
        hide: true,
        querystring: z.object({ to: z.string().min(3).max(254) }),
      },
    },
    (request, reply) => {
      const email = outbox.latest(request.query.to);
      if (!email) return reply.status(404).send();
      return { to: email.to, subject: email.subject, text: email.text };
    },
  );
  done();
};
