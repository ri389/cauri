import type {
  AuditAction,
  CalendarDate,
  ContributionDisplayStatus,
  Frequency,
  MembershipRole,
  PaymentMethod,
  PayoutOrderMode,
  TontineStatus,
} from '@cauri/domain';

/**
 * French labels and formatting shared by the web and mobile clients.
 * Formatting is implemented by hand (no Intl) so that every device, including
 * entry-level Android phones, renders exactly the same text.
 */

const NBSP = ' ';

export const frequencyLabelsFr: Readonly<Record<Frequency, string>> = {
  WEEKLY: 'Hebdomadaire',
  MONTHLY: 'Mensuelle',
};

export const payoutOrderModeLabelsFr: Readonly<Record<PayoutOrderMode, string>> = {
  MANUAL: 'Fixé par l’organisateur',
  RANDOM_DRAW: 'Tirage au sort',
};

export const paymentMethodLabelsFr: Readonly<Record<PaymentMethod, string>> = {
  CASH: 'Espèces',
  MTN_MOMO: 'MTN MoMo',
  MOOV_MONEY: 'Moov Money',
};

export const contributionStatusLabelsFr: Readonly<Record<ContributionDisplayStatus, string>> = {
  PENDING: 'En attente',
  DECLARED: 'Déclarée',
  CONFIRMED: 'Confirmée',
  LATE: 'En retard',
};

export const tontineStatusLabelsFr: Readonly<Record<TontineStatus, string>> = {
  DRAFT: 'Inscriptions ouvertes',
  MEMBERS_LOCKED: 'Liste validée',
  ACTIVE: 'En cours',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
};

export const roleLabelsFr: Readonly<Record<MembershipRole, string>> = {
  ORGANIZER: 'Organisateur',
  MEMBER: 'Membre',
};

export const auditActionLabelsFr: Readonly<Record<AuditAction, string>> = {
  TONTINE_CREATED: 'Tontine créée',
  TONTINE_UPDATED: 'Tontine modifiée',
  TONTINE_CANCELLED: 'Tontine annulée',
  INVITATION_CREATED: 'Lien d’invitation créé',
  INVITATION_REVOKED: 'Lien d’invitation désactivé',
  MEMBER_JOINED: 'Nouveau membre',
  MEMBER_LEFT: 'Membre parti',
  MEMBER_REMOVED: 'Membre retiré',
  MEMBERS_LOCKED: 'Liste des membres validée',
  MEMBERS_UNLOCKED: 'Liste des membres rouverte',
  PAYOUT_ORDER_SET: 'Ordre de passage fixé',
  DRAW_COMMITTED: 'Tirage au sort scellé',
  DRAW_REVEALED: 'Tirage au sort révélé',
  TONTINE_STARTED: 'Tontine démarrée',
  CONTRIBUTION_DECLARED: 'Paiement déclaré',
  DECLARATION_CONFIRMED: 'Paiement confirmé',
  DECLARATION_REJECTED: 'Paiement rejeté',
  PAYMENT_RECORDED: 'Paiement enregistré par l’organisateur',
  PAYOUT_RECORDED: 'Versement au bénéficiaire',
  TONTINE_COMPLETED: 'Tontine terminée',
};

/** `25000` → `25 000 FCFA` (non-breaking spaces). */
export function formatFcfa(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const digits = Math.abs(Math.trunc(amount)).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped}${NBSP}FCFA`;
}

const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

const WEEKDAYS_FR = [
  'dimanche',
  'lundi',
  'mardi',
  'mercredi',
  'jeudi',
  'vendredi',
  'samedi',
] as const;

/** `2027-01-05` → `5 janvier 2027`, or `mardi 5 janvier 2027` with the weekday. */
export function formatDateFr(date: CalendarDate, options: { weekday?: boolean } = {}): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const base = `${day === 1 ? '1er' : String(day)} ${MONTHS_FR[month - 1] ?? ''} ${year}`;
  if (!options.weekday) return base;
  const weekday = WEEKDAYS_FR[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? '';
  return `${weekday} ${base}`;
}

/** Human distance to a due date: "aujourd’hui", "dans 3 jours", "en retard de 2 jours". */
export function formatDueInFr(daysUntilDue: number): string {
  if (daysUntilDue === 0) return 'aujourd’hui';
  if (daysUntilDue === 1) return 'demain';
  if (daysUntilDue === -1) return 'hier';
  const days = Math.abs(daysUntilDue);
  return daysUntilDue > 0 ? `dans ${days} jours` : `il y a ${days} jours`;
}
