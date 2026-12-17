import { DOMAIN_ERROR_CODES, type DomainErrorCode } from '@cauri/domain';
import { z } from 'zod';

/** Errors raised by the API itself (on top of business-rule violations). */
export const API_ONLY_ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'TOKEN_EXPIRED',
  'INVALID_TOKEN',
  'SESSION_REVOKED',
  'PHONE_ALREADY_REGISTERED',
  'NOT_FOUND',
  'INVITATION_INVALID',
  'ALREADY_MEMBER',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_REUSED',
  'CONCURRENT_MODIFICATION',
  'RATE_LIMITED',
  'INVALID_IMAGE',
  'RESET_CODE_INVALID',
  'EMAIL_CODE_INVALID',
  'EMAIL_ALREADY_USED',
  'EMAIL_NOT_SENT',
  'ACCOUNT_HAS_ACTIVE_TONTINES',
  'INTERNAL_ERROR',
] as const;

export const API_ERROR_CODES = [...DOMAIN_ERROR_CODES, ...API_ONLY_ERROR_CODES] as const;
export type ApiErrorCode = DomainErrorCode | (typeof API_ONLY_ERROR_CODES)[number];

/**
 * Every error response, inspired by RFC 9457 (Problem Details).
 * `code` is the stable contract clients switch on; `title`/`detail` are for
 * developers and logs, users see {@link errorMessagesFr}.
 */
export const problemSchema = z
  .object({
    type: z.string(),
    status: z.number().int(),
    code: z.enum(API_ERROR_CODES),
    title: z.string(),
    detail: z.string().optional(),
    requestId: z.string().optional(),
    errors: z
      .array(z.object({ path: z.string(), code: z.string(), message: z.string() }))
      .optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  })
  .meta({ id: 'Problem', description: 'Error response (RFC 9457 style)' });
export type Problem = z.infer<typeof problemSchema>;

export const errorMessagesFr: Readonly<Record<ApiErrorCode, string>> = {
  INVALID_AMOUNT: 'Le montant est invalide.',
  INVALID_MEMBER_COUNT: 'Le nombre de membres est invalide.',
  INVALID_DATE: 'La date est invalide.',
  INVALID_GRACE_PERIOD:
    'Le délai de grâce doit être compris entre 0 et 14 jours, et plus court que l’intervalle entre deux tours.',
  INVALID_FREQUENCY: 'Choisissez un intervalle de 1 à 31 jours, 1 à 12 semaines ou 1 à 12 mois.',
  START_DATE_IN_PAST: 'La date de début ne peut pas être dans le passé.',
  INVALID_STATUS_TRANSITION: 'Cette action n’est pas possible à ce stade de la tontine.',
  TONTINE_NOT_EDITABLE: 'Cette tontine ne peut plus être modifiée.',
  FIELD_LOCKED: 'Certains champs ne peuvent plus être modifiés.',
  TONTINE_NOT_OPEN_FOR_JOINING: 'La liste des membres de cette tontine est déjà validée.',
  TONTINE_NOT_ACTIVE: 'Cette tontine n’est pas en cours.',
  NOT_ENOUGH_MEMBERS: 'Il faut au moins 2 membres pour démarrer une tontine.',
  TOO_MANY_MEMBERS: 'Une tontine compte au maximum 100 membres.',
  INVALID_PAYOUT_ORDER: 'L’ordre de passage doit contenir chaque membre une seule fois.',
  DUPLICATE_PARTICIPANT: 'Un participant apparaît deux fois dans le tirage.',
  INVALID_DRAW_SEED: 'La graine du tirage est invalide.',
  CONTRIBUTION_ALREADY_DECLARED: 'Un paiement est déjà en attente de confirmation.',
  CONTRIBUTION_ALREADY_CONFIRMED: 'Cette cotisation est déjà confirmée.',
  CONTRIBUTION_NOT_DECLARED: 'Aucun paiement n’a été déclaré pour cette cotisation.',
  DECLARATION_ALREADY_REVIEWED: 'Ce paiement a déjà été traité.',
  INVALID_REJECTION_REASON: 'Indiquez le motif du rejet (3 à 500 caractères).',
  ROUND_NOT_FULLY_CONFIRMED:
    'Toutes les cotisations du tour doivent être confirmées avant le versement.',
  PREVIOUS_ROUND_NOT_PAID_OUT: 'Le tour précédent doit d’abord être versé.',
  PAYOUT_ALREADY_RECORDED: 'Le versement de ce tour est déjà enregistré.',
  FORBIDDEN: 'Vous n’avez pas le droit d’effectuer cette action.',
  VALIDATION_FAILED: 'Certaines informations sont invalides.',
  UNAUTHENTICATED: 'Veuillez vous connecter.',
  INVALID_CREDENTIALS: 'Numéro, adresse e-mail ou mot de passe incorrect.',
  TOKEN_EXPIRED: 'Votre session a expiré. Veuillez vous reconnecter.',
  INVALID_TOKEN: 'Votre session n’est pas valide. Veuillez vous reconnecter.',
  SESSION_REVOKED: 'Votre session a été fermée. Veuillez vous reconnecter.',
  PHONE_ALREADY_REGISTERED: 'Un compte existe déjà avec ce numéro.',
  NOT_FOUND: 'Élément introuvable.',
  INVALID_IMAGE:
    'Cette image est illisible. Choisissez une photo JPEG, PNG ou WebP de moins de 5 Mo.',
  RESET_CODE_INVALID:
    'Ce code est incorrect ou a expiré. Vérifiez l’e-mail reçu, ou demandez un nouveau code.',
  EMAIL_CODE_INVALID:
    'Ce code est incorrect ou a expiré. Vérifiez l’e-mail reçu, ou demandez un nouveau code.',
  EMAIL_ALREADY_USED: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
  EMAIL_NOT_SENT:
    'L’e-mail n’a pas pu être envoyé. Vérifiez l’adresse, ou réessayez dans quelques minutes.',
  ACCOUNT_HAS_ACTIVE_TONTINES:
    'Vous faites encore partie d’une tontine en préparation ou en cours. Quittez-la, ou attendez qu’elle se termine, avant de supprimer votre compte.',
  INVITATION_INVALID: 'Ce lien d’invitation n’est plus valable.',
  ALREADY_MEMBER: 'Vous êtes déjà membre de cette tontine.',
  IDEMPOTENCY_KEY_REQUIRED: 'La requête est incomplète. Veuillez réessayer.',
  IDEMPOTENCY_KEY_REUSED: 'Cette requête a déjà été envoyée avec d’autres informations.',
  CONCURRENT_MODIFICATION: 'Les données ont changé entre-temps. Veuillez réessayer.',
  RATE_LIMITED: 'Trop de tentatives. Patientez un instant avant de réessayer.',
  INTERNAL_ERROR: 'Une erreur inattendue est survenue. Veuillez réessayer.',
};

export function errorMessageFr(code: string): string {
  return (
    (errorMessagesFr as Readonly<Record<string, string>>)[code] ?? errorMessagesFr.INTERNAL_ERROR
  );
}
