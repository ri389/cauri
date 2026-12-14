import { MEMBERSHIP_ROLES } from '@cauri/domain';
import { z } from 'zod';
import { calendarDateSchema, fcfaSchema, idSchema, timestampSchema } from './common.js';
import { frequencyOutputSchema } from './tontines.js';

export const memberStandingSchema = z
  .object({
    payoutRoundNumber: z.number().int().nullable(),
    hasReceivedPayout: z.boolean(),
    confirmedCount: z.number().int(),
    confirmedAmount: fcfaSchema,
    declaredCount: z.number().int(),
    lateCount: z.number().int(),
    lateAmount: fcfaSchema,
    dueCount: z.number().int(),
    upToDate: z.boolean(),
  })
  .meta({ id: 'MemberStanding' });
export type MemberStandingDto = z.infer<typeof memberStandingSchema>;

export const memberSchema = z
  .object({
    membershipId: idSchema,
    userId: idSchema,
    displayName: z.string(),
    /** Null when the member has deleted their account. */
    phone: z.string().nullable(),
    /** Null without a profile photo. */
    avatarUpdatedAt: timestampSchema.nullable(),
    role: z.enum(MEMBERSHIP_ROLES),
    payoutPosition: z.number().int().nullable(),
    joinedAt: timestampSchema,
    /** Null until the tontine starts. */
    standing: memberStandingSchema.nullable(),
  })
  .meta({ id: 'Member' });
export type Member = z.infer<typeof memberSchema>;

export const memberListSchema = z
  .object({ items: z.array(memberSchema) })
  .meta({ id: 'MemberList' });
export type MemberList = z.infer<typeof memberListSchema>;

export const invitationSchema = z
  .object({
    id: idSchema,
    code: z.string(),
    createdAt: timestampSchema,
    expiresAt: timestampSchema.nullable(),
  })
  .meta({ id: 'Invitation' });
export type Invitation = z.infer<typeof invitationSchema>;

/** Public preview shown on the WhatsApp landing page, before login. */
export const invitationPreviewSchema = z
  .object({
    code: z.string(),
    tontine: z.object({
      name: z.string(),
      contributionAmount: fcfaSchema,
      frequency: frequencyOutputSchema,
      startDate: calendarDateSchema,
      memberCount: z.number().int(),
      organizerName: z.string(),
    }),
  })
  .meta({ id: 'InvitationPreview' });
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;

export const invitationCodeSchema = z
  .string()
  .regex(/^[A-Za-z0-9]{16,32}$/)
  .meta({ description: 'Invitation code from the shared link' });
