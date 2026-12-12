import {
  CONTRIBUTION_DISPLAY_STATUSES,
  CONTRIBUTION_STATUSES,
  DECLARATION_STATUSES,
  PAYMENT_METHODS,
  REJECTION_REASON_MAX_LENGTH,
  REJECTION_REASON_MIN_LENGTH,
} from '@cauri/domain';
import { z } from 'zod';
import {
  calendarDateSchema,
  fcfaSchema,
  idSchema,
  optionalTextSchema,
  timestampSchema,
  userSummarySchema,
} from './common.js';

const paymentReferenceSchema = optionalTextSchema(64).meta({
  description: 'Optional transaction reference (e.g. MoMo transaction ID)',
});

export const declarePaymentBodySchema = z
  .object({
    method: z.enum(PAYMENT_METHODS),
    reference: paymentReferenceSchema,
  })
  .meta({ id: 'DeclarePaymentBody' });
export type DeclarePaymentBody = z.input<typeof declarePaymentBodySchema>;

/** The organizer records cash (or a transfer) received directly. */
export const recordPaymentBodySchema = declarePaymentBodySchema.meta({ id: 'RecordPaymentBody' });
export type RecordPaymentBody = DeclarePaymentBody;

export const rejectDeclarationBodySchema = z
  .object({
    reason: z
      .string()
      .transform((value) => value.trim().replace(/\s+/g, ' '))
      .pipe(z.string().min(REJECTION_REASON_MIN_LENGTH).max(REJECTION_REASON_MAX_LENGTH)),
  })
  .meta({ id: 'RejectDeclarationBody' });
export type RejectDeclarationBody = z.input<typeof rejectDeclarationBodySchema>;

export const recordPayoutBodySchema = declarePaymentBodySchema.meta({ id: 'RecordPayoutBody' });
export type RecordPayoutBody = DeclarePaymentBody;

export const declarationSchema = z
  .object({
    id: idSchema,
    contributionId: idSchema,
    method: z.enum(PAYMENT_METHODS),
    reference: z.string().nullable(),
    amount: fcfaSchema,
    status: z.enum(DECLARATION_STATUSES),
    declaredAt: timestampSchema,
    declaredBy: userSummarySchema,
    declaredLate: z.boolean(),
    reviewedAt: timestampSchema.nullable(),
    reviewedBy: userSummarySchema.nullable(),
    rejectionReason: z.string().nullable(),
  })
  .meta({ id: 'Declaration' });
export type Declaration = z.infer<typeof declarationSchema>;

export const contributionSchema = z
  .object({
    id: idSchema,
    roundNumber: z.number().int(),
    dueDate: calendarDateSchema,
    membershipId: idSchema,
    displayName: z.string(),
    amountDue: fcfaSchema,
    status: z.enum(CONTRIBUTION_STATUSES),
    displayStatus: z.enum(CONTRIBUTION_DISPLAY_STATUSES),
    confirmedAt: timestampSchema.nullable(),
    /** Most recent declaration first. */
    declarations: z.array(declarationSchema),
  })
  .meta({ id: 'Contribution' });
export type Contribution = z.infer<typeof contributionSchema>;

export const payoutSchema = z
  .object({
    id: idSchema,
    roundNumber: z.number().int(),
    amount: fcfaSchema,
    method: z.enum(PAYMENT_METHODS),
    reference: z.string().nullable(),
    paidAt: timestampSchema,
    confirmedBy: userSummarySchema,
  })
  .meta({ id: 'Payout' });
export type Payout = z.infer<typeof payoutSchema>;

/** A declaration waiting for the organizer, with what it pays. */
export const pendingDeclarationSchema = z
  .object({
    declaration: declarationSchema,
    roundId: idSchema,
    roundNumber: z.number().int(),
    dueDate: calendarDateSchema,
    membershipId: idSchema,
    displayName: z.string(),
  })
  .meta({ id: 'PendingDeclaration' });
export type PendingDeclaration = z.infer<typeof pendingDeclarationSchema>;

export const pendingDeclarationListSchema = z
  .object({ items: z.array(pendingDeclarationSchema) })
  .meta({ id: 'PendingDeclarationList' });
export type PendingDeclarationList = z.infer<typeof pendingDeclarationListSchema>;
