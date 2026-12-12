import {
  isCalendarDate,
  MAX_CONTRIBUTION_FCFA,
  MIN_CONTRIBUTION_FCFA,
  type CalendarDate,
} from '@cauri/domain';
import { z } from 'zod';
import { normalizePhone } from './phone.js';

export const idSchema = z.uuid().meta({ description: 'UUID identifier' });

/** `YYYY-MM-DD`, validated as a real date. */
export const calendarDateSchema = z
  .string()
  .refine((value): value is CalendarDate => isCalendarDate(value), {
    error: 'Expected a valid date (YYYY-MM-DD)',
  })
  .meta({ description: 'Calendar date (YYYY-MM-DD), Benin time', example: '2027-01-05' });

export const timestampSchema = z.iso
  .datetime()
  .meta({ description: 'ISO-8601 instant (UTC)', example: '2026-12-12T09:30:00.000Z' });

/** Whole FCFA, never a decimal. */
export const fcfaSchema = z
  .number()
  .int()
  .nonnegative()
  .meta({ description: 'Amount in FCFA (integer, XOF has no minor unit)', example: 10000 });

export const contributionAmountSchema = z
  .number()
  .int()
  .min(MIN_CONTRIBUTION_FCFA)
  .max(MAX_CONTRIBUTION_FCFA)
  .meta({ description: 'Contribution per member and per round, in FCFA', example: 10000 });

/** Accepts local Benin formats and international numbers; outputs E.164. */
export const phoneSchema = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const normalized = normalizePhone(value);
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: 'Invalid phone number' });
      return z.NEVER;
    }
    return normalized;
  })
  .meta({ description: 'Phone number, normalized to E.164', example: '+2290197000000' });

/** Trims and collapses inner whitespace. */
export const displayTextSchema = (min: number, max: number) =>
  z
    .string()
    .transform((value) => value.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(min).max(max));

/** Optional free text: absent, null and blank all mean "not provided". */
export const optionalTextSchema = (max: number) =>
  z
    .string()
    .nullish()
    .transform((value) => {
      const trimmed = value?.trim();
      return trimmed === undefined || trimmed === '' ? null : trimmed;
    })
    .pipe(z.string().max(max).nullable());

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{16,128}$/, 'Expected 16 to 128 characters: letters, digits, "-" or "_"')
  .meta({ description: 'Client-generated unique key (a UUID is recommended)' });

export const paginationQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });

export const userSummarySchema = z.object({
  userId: idSchema,
  displayName: z.string(),
});
export type UserSummary = z.infer<typeof userSummarySchema>;
