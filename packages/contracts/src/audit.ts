import { AUDIT_ACTIONS } from '@cauri/domain';
import { z } from 'zod';
import { idSchema, paginated, timestampSchema, userSummarySchema } from './common.js';

export const auditEventSchema = z
  .object({
    seq: z.number().int(),
    action: z.enum(AUDIT_ACTIONS),
    actor: userSummarySchema.nullable(),
    entityType: z.string(),
    entityId: z.string(),
    data: z.unknown(),
    occurredAt: timestampSchema,
    prevHash: z.string(),
    hash: z.string(),
  })
  .meta({ id: 'AuditEvent' });
export type AuditEventDto = z.infer<typeof auditEventSchema>;

export const auditEventPageSchema = paginated(auditEventSchema).meta({ id: 'AuditEventPage' });
export type AuditEventPage = z.infer<typeof auditEventPageSchema>;

export const auditChainVerificationSchema = z
  .object({
    tontineId: idSchema,
    valid: z.boolean(),
    eventCount: z.number().int(),
    brokenAtSeq: z.number().int().nullable(),
    reason: z.enum(['SEQUENCE_GAP', 'PREV_HASH_MISMATCH', 'HASH_MISMATCH']).nullable(),
    verifiedAt: timestampSchema,
  })
  .meta({ id: 'AuditChainVerification' });
export type AuditChainVerificationDto = z.infer<typeof auditChainVerificationSchema>;
