import { CONTRIBUTION_DISPLAY_STATUSES } from '@cauri/domain';
import { z } from 'zod';
import { calendarDateSchema, fcfaSchema, idSchema } from './common.js';
import { memberStandingSchema } from './members.js';
import { roundDetailSchema, URGENCIES } from './rounds.js';
import { tontineSchema } from './tontines.js';

/** Everything the tontine home screen needs, in one request (slow networks). */
export const tontineDashboardSchema = z
  .object({
    tontine: tontineSchema,
    currentRound: roundDetailSchema.nullable(),
    nextBeneficiary: z.object({ membershipId: idSchema, displayName: z.string() }).nullable(),
    totals: z.object({
      collected: fcfaSchema,
      expected: fcfaSchema,
      roundsPaidOut: z.number().int(),
      roundsTotal: z.number().int(),
      lateContributionCount: z.number().int(),
      lateAmount: fcfaSchema,
    }),
    myStanding: memberStandingSchema.nullable(),
    /** Declarations waiting for the organizer (0 for members). */
    pendingReviewCount: z.number().int(),
  })
  .meta({ id: 'TontineDashboard' });
export type TontineDashboard = z.infer<typeof tontineDashboardSchema>;

/** Cross-tontine view for the signed-in user: what they owe, soonest first. */
export const myDueSchema = z.object({
  contributionId: idSchema,
  tontineId: idSchema,
  tontineName: z.string(),
  roundId: idSchema,
  roundNumber: z.number().int(),
  dueDate: calendarDateSchema,
  amountDue: fcfaSchema,
  displayStatus: z.enum(CONTRIBUTION_DISPLAY_STATUSES),
  urgency: z.enum(URGENCIES),
});
export type MyDue = z.infer<typeof myDueSchema>;

export const myDashboardSchema = z
  .object({
    dues: z.array(myDueSchema),
    pendingReviews: z.array(
      z.object({ tontineId: idSchema, tontineName: z.string(), count: z.number().int() }),
    ),
  })
  .meta({ id: 'MyDashboard' });
export type MyDashboard = z.infer<typeof myDashboardSchema>;
