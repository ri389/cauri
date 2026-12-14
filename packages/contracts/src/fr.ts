import type {
  AuditAction,
  CalendarDate,
  ContributionDisplayStatus,
  Frequency,
  MembershipRole,
  PaymentMethod,
  PayoutOrderMode,
  TontineStatus,
  Urgency,
} from '@cauri/domain';

/**
 * French labels and formatting shared by the web and mobile clients.
 * Formatting is implemented by hand (no Intl) so that every device, including
 * entry-level Android phones, renders exactly the same text.
 */

const NBSP = ' ';

const UNIT_PLURALS_FR = { DAY: 'jours', WEEK: 'semaines', MONTH: 'mois' } as const;

/** "Quotidienne", "Hebdomadaire", "Mensuelle", "Toutes les 2 semaines", "Tous les 5 jours"... */
export function frequencyLabelFr({ unit, interval }: Frequency): string {
  if (interval === 1) {
    return { DAY: 'Quotidienne', WEEK: 'Hebdomadaire', MONTH: 'Mensuelle' }[unit];
  }
  return `${unit === 'WEEK' ? 'Toutes' : 'Tous'} les ${interval} ${UNIT_PLURALS_FR[unit]}`;
}

/** The frequency inside a sentence: "chaque mois", "toutes les 2 semaines", "tous les 5 jours"... */
export function frequencyPhraseFr({ unit, interval }: Frequency): string {
  if (interval === 1) {
    return { DAY: 'chaque jour', WEEK: 'chaque semaine', MONTH: 'chaque mois' }[unit];
  }
  return `${unit === 'WEEK' ? 'toutes' : 'tous'} les ${interval} ${UNIT_PLURALS_FR[unit]}`;
}

/** Unit name after a number, for a form: "jour(s)", "semaine(s)", "mois". */
export function frequencyUnitLabelFr(unit: Frequency['unit'], interval: number): string {
  if (interval > 1) return UNIT_PLURALS_FR[unit];
  return { DAY: 'jour', WEEK: 'semaine', MONTH: 'mois' }[unit];
}

export const payoutOrderModeLabelsFr: Readonly<Record<PayoutOrderMode, string>> = {
  MANUAL: 'Manuel',
  RANDOM_DRAW: 'Tirage au sort',
};

export const paymentMethodLabelsFr: Readonly<Record<PaymentMethod, string>> = {
  CASH: 'Espèces',
  MTN_MOMO: 'MTN MoMo',
  MOOV_MONEY: 'Moov Money',
};

export const contributionStatusLabelsFr: Readonly<Record<ContributionDisplayStatus, string>> = {
  PENDING: 'À payer',
  DECLARED: 'En attente',
  CONFIRMED: 'Payé',
  LATE: 'En retard',
};

export const urgencyLabelsFr: Readonly<Record<Urgency, string>> = {
  DONE: 'Fait',
  OVERDUE: 'En retard',
  DUE_TODAY: 'Aujourd’hui',
  DUE_SOON: 'Bientôt',
  UPCOMING: 'À venir',
};

export const tontineStatusLabelsFr: Readonly<Record<TontineStatus, string>> = {
  DRAFT: 'Brouillon',
  MEMBERS_LOCKED: 'Membres validés',
  ACTIVE: 'En cours',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
};

export const roleLabelsFr: Readonly<Record<MembershipRole, string>> = {
  ORGANIZER: 'Organisateur·rice',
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

/** Month names, January first, for calendars and dates. */
export const MONTHS_FR = [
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
  const base = `${day === 1 ? '1er' : String(day)} ${MONTHS_FR[month - 1] as string} ${year}`;
  if (!options.weekday) return base;
  const weekday = WEEKDAYS_FR[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] as string;
  return `${weekday} ${base}`;
}

/** Human distance to a due date: "aujourd’hui", "dans 3 jours", "en retard de 2 jours". */
export function formatDueInFr(daysUntilDue: number): string {
  if (daysUntilDue === 0) return 'aujourd’hui';
  if (daysUntilDue === 1) return 'demain';
  const days = Math.abs(daysUntilDue);
  if (daysUntilDue > 0) return `dans ${days} jours`;
  return days === 1 ? 'en retard d’1 jour' : `en retard de ${days} jours`;
}

const SHORT_MONTHS_FR = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

/** `2027-01-07` → `7 janv. 2027`, for lists and cards. */
export function formatDateShortFr(date: CalendarDate): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return `${String(day)} ${SHORT_MONTHS_FR[month - 1] as string} ${year}`;
}

/** Benin (Africa/Porto-Novo) is UTC+1 all year round, without daylight saving time. */
const BENIN_OFFSET_MS = 60 * 60 * 1000;

/** An instant in Benin time: `4 janv. 2027 · 10:12`. */
export function formatInstantFr(iso: string): string {
  const local = new Date(new Date(iso).getTime() + BENIN_OFFSET_MS);
  const date = local.toISOString().slice(0, 10) as CalendarDate;
  const time = local.toISOString().slice(11, 16);
  return `${formatDateShortFr(date)} · ${time}`;
}
