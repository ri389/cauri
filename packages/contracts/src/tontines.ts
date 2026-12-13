import {
  FREQUENCY_UNITS,
  MAX_FREQUENCY_INTERVAL,
  MAX_GRACE_PERIOD_DAYS,
  MEMBERSHIP_ROLES,
  PAYOUT_ORDER_MODES,
  TONTINE_STATUSES,
} from '@cauri/domain';
import { z } from 'zod';
import {
  calendarDateSchema,
  contributionAmountSchema,
  displayTextSchema,
  fcfaSchema,
  idSchema,
  timestampSchema,
} from './common.js';

export const tontineNameSchema = displayTextSchema(3, 80).meta({
  description: 'Tontine name',
  example: 'Tontine des commerçantes de Dantokpa',
});

/** One round every `interval` units: `{ unit: 'WEEK', interval: 2 }` is every two weeks. */
export const frequencySchema = z
  .object({
    unit: z.enum(FREQUENCY_UNITS),
    interval: z.number().int().min(1),
  })
  .refine(({ unit, interval }) => interval <= MAX_FREQUENCY_INTERVAL[unit], {
    error: 'Interval too long for this unit (max 31 days, 12 weeks or 12 months)',
    path: ['interval'],
  })
  .meta({ id: 'Frequency', example: { unit: 'WEEK', interval: 2 } });

/** Response shape: no refinement, the stored value is trusted. */
export const frequencyOutputSchema = z.object({
  unit: z.enum(FREQUENCY_UNITS),
  interval: z.number().int(),
});

export const gracePeriodDaysSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_GRACE_PERIOD_DAYS)
  .meta({ description: 'Days after the due date before a contribution is late' });

const tontineSettingsShape = {
  name: tontineNameSchema,
  contributionAmount: contributionAmountSchema,
  frequency: frequencySchema,
  startDate: calendarDateSchema,
  payoutOrderMode: z.enum(PAYOUT_ORDER_MODES),
  gracePeriodDays: gracePeriodDaysSchema,
};

export const createTontineBodySchema = z
  .object({ ...tontineSettingsShape, gracePeriodDays: gracePeriodDaysSchema.default(0) })
  .meta({ id: 'CreateTontineBody' });
export type CreateTontineBody = z.input<typeof createTontineBodySchema>;

/** Partial update: no defaults here, a missing field must stay untouched. */
export const updateTontineBodySchema = z
  .object(tontineSettingsShape)
  .partial()
  .refine((body) => Object.keys(body).length > 0, {
    error: 'At least one field must be provided',
  })
  .meta({ id: 'UpdateTontineBody' });
export type UpdateTontineBody = z.input<typeof updateTontineBodySchema>;

export const myMembershipSchema = z.object({
  membershipId: idSchema,
  role: z.enum(MEMBERSHIP_ROLES),
});

export const tontineSchema = z
  .object({
    id: idSchema,
    name: z.string(),
    contributionAmount: fcfaSchema,
    frequency: frequencyOutputSchema,
    startDate: calendarDateSchema,
    payoutOrderMode: z.enum(PAYOUT_ORDER_MODES),
    gracePeriodDays: z.number().int(),
    status: z.enum(TONTINE_STATUSES),
    memberCount: z.number().int(),
    /** Pot per round at the current member count. */
    potAmount: fcfaSchema,
    organizer: z.object({ userId: idSchema, displayName: z.string() }),
    myMembership: myMembershipSchema,
    createdAt: timestampSchema,
    startedAt: timestampSchema.nullable(),
    completedAt: timestampSchema.nullable(),
    cancelledAt: timestampSchema.nullable(),
  })
  .meta({ id: 'Tontine' });
export type Tontine = z.infer<typeof tontineSchema>;

export const tontineListSchema = z
  .object({ items: z.array(tontineSchema) })
  .meta({ id: 'TontineList' });
export type TontineList = z.infer<typeof tontineListSchema>;

export const setPayoutOrderBodySchema = z
  .object({ membershipIds: z.array(idSchema).min(2).max(100) })
  .meta({ id: 'SetPayoutOrderBody', description: 'Members in payout order (round 1 first)' });
export type SetPayoutOrderBody = z.infer<typeof setPayoutOrderBodySchema>;
