import { CONTRIBUTION_DISPLAY_STATUSES } from '@cauri/domain';
import { z } from 'zod';
import { calendarDateSchema, fcfaSchema, idSchema } from './common.js';
import { contributionSchema, payoutSchema } from './payments.js';

export const URGENCIES = ['DONE', 'OVERDUE', 'DUE_TODAY', 'DUE_SOON', 'UPCOMING'] as const;

export const roundSummarySchema = z
  .object({
    id: idSchema,
    number: z.number().int(),
    dueDate: calendarDateSchema,
    beneficiary: z.object({ membershipId: idSchema, displayName: z.string() }),
    expectedPot: fcfaSchema,
    collectedAmount: fcfaSchema,
    declaredAmount: fcfaSchema,
    counts: z.record(z.enum(CONTRIBUTION_DISPLAY_STATUSES), z.number().int()),
    fullyConfirmed: z.boolean(),
    paidOut: z.boolean(),
    urgency: z.enum(URGENCIES),
  })
  .meta({ id: 'RoundSummary' });
export type RoundSummary = z.infer<typeof roundSummarySchema>;

export const roundListSchema = z
  .object({ items: z.array(roundSummarySchema) })
  .meta({ id: 'RoundList' });
export type RoundList = z.infer<typeof roundListSchema>;

export const roundDetailSchema = roundSummarySchema
  .extend({
    contributions: z.array(contributionSchema),
    payout: payoutSchema.nullable(),
  })
  .meta({ id: 'RoundDetail' });
export type RoundDetail = z.infer<typeof roundDetailSchema>;
