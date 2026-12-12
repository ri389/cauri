import { z } from 'zod';
import { idSchema, timestampSchema } from './common.js';

export const drawSchema = z
  .object({
    algorithm: z.string().meta({ example: 'cauri-draw-v1' }),
    participants: z.array(z.object({ membershipId: idSchema, displayName: z.string() })),
    participantsHash: z.string(),
    seedCommitment: z
      .string()
      .meta({ description: 'SHA-256 of the seed, published before the draw' }),
    committedAt: timestampSchema,
    /** Revealed when the tontine starts. */
    seed: z.string().nullable(),
    revealedAt: timestampSchema.nullable(),
    resultOrder: z.array(idSchema).nullable(),
  })
  .meta({
    id: 'Draw',
    description: 'Commit-reveal random draw of the payout order, verifiable by every member',
  });
export type Draw = z.infer<typeof drawSchema>;
