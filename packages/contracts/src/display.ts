/**
 * Display helpers shared by the web site and the mobile app: due distances,
 * status badges, names, plurals, and which payments the home screen shows.
 */
import {
  calendarDateAt,
  daysBetween,
  type CalendarDate,
  type ContributionDisplayStatus,
  type TontineStatus,
  type Urgency,
} from '@cauri/domain';
import type { MyDue } from './dashboard.js';
import {
  contributionStatusLabelsFr,
  formatDueInFr,
  tontineStatusLabelsFr,
  urgencyLabelsFr,
} from './fr.js';

export type Tone = 'ok' | 'wait' | 'todo' | 'late' | 'info';

/** Today's date in Benin. */
export function todayInBenin(now: Date = new Date()): CalendarDate {
  return calendarDateAt(now);
}

export function daysUntil(dueDate: CalendarDate, now: Date = new Date()): number {
  return daysBetween(todayInBenin(now), dueDate);
}

/** "dans 3 jours", "aujourd’hui", "en retard de 2 jours". */
export function dueIn(dueDate: CalendarDate, now: Date = new Date()): string {
  return formatDueInFr(daysUntil(dueDate, now));
}

/** "Rachidatou Sanni" → "RS". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? '');
  const letters =
    words.length > 1 ? [first[0], Array.from(words.at(-1) ?? '')[0]] : first.slice(0, 2);
  return letters.join('').toLocaleUpperCase('fr');
}

/** First name only, for compact sentences ("Bio a déclaré…"). */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

const CONTRIBUTION_TONES: Readonly<Record<ContributionDisplayStatus, Tone>> = {
  CONFIRMED: 'ok',
  DECLARED: 'wait',
  PENDING: 'todo',
  LATE: 'late',
};

export function contributionBadge(status: ContributionDisplayStatus) {
  return { tone: CONTRIBUTION_TONES[status], label: contributionStatusLabelsFr[status] };
}

const URGENCY_TONES: Readonly<Record<Urgency, Tone>> = {
  DONE: 'ok',
  OVERDUE: 'late',
  DUE_TODAY: 'wait',
  DUE_SOON: 'wait',
  UPCOMING: 'todo',
};

export function urgencyBadge(urgency: Urgency) {
  return { tone: URGENCY_TONES[urgency], label: urgencyLabelsFr[urgency] };
}

const TONTINE_TONES: Readonly<Record<TontineStatus, Tone>> = {
  DRAFT: 'todo',
  MEMBERS_LOCKED: 'info',
  ACTIVE: 'ok',
  COMPLETED: 'info',
  CANCELLED: 'late',
};

export function tontineBadge(status: TontineStatus) {
  return { tone: TONTINE_TONES[status], label: tontineStatusLabelsFr[status] };
}

/** Colour of the "due in" text next to an amount. */
export function dueTone(days: number, late: boolean): Tone {
  if (late) return 'late';
  return days <= 3 ? 'wait' : 'todo';
}

/** "1 membre", "6 membres". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

/** Share of `part` in `total`, as a whole percentage between 0 and 100. */
export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}

export interface DueSelection {
  /** What the home page shows, soonest first. */
  shown: MyDue[];
  /** Rounds left out, by tontine: they are reached through the tontine's rounds. */
  later: { tontineId: string; tontineName: string; count: number }[];
}

/**
 * Keeps, for each tontine, what needs attention: every late or declared
 * payment, then the next one to pay. Rounds further ahead are only counted,
 * so the round due today is not lost among months of future ones.
 */
export function selectDues(dues: readonly MyDue[]): DueSelection {
  const open = dues
    .filter((due) => due.displayStatus !== 'CONFIRMED')
    // `sort` on the filtered copy: Hermes (the mobile app) has no `toSorted`.
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.roundNumber - b.roundNumber);
  const shown: MyDue[] = [];
  const later = new Map<string, DueSelection['later'][number]>();
  const nextTaken = new Set<string>();
  for (const due of open) {
    if (due.displayStatus === 'LATE' || due.displayStatus === 'DECLARED') {
      shown.push(due);
    } else if (!nextTaken.has(due.tontineId)) {
      nextTaken.add(due.tontineId);
      shown.push(due);
    } else {
      const entry = later.get(due.tontineId) ?? {
        tontineId: due.tontineId,
        tontineName: due.tontineName,
        count: 0,
      };
      entry.count += 1;
      later.set(due.tontineId, entry);
    }
  }
  return { shown, later: [...later.values()] };
}

/** French messages for invalid fields, by field name. */
export const fieldMessagesFr: Readonly<Record<string, string>> = {
  phone: 'Entrez un numéro béninois valide, par exemple 01 97 00 00 01.',
  password: 'Le mot de passe ne remplit pas toutes les conditions ci-dessus.',
  newPassword: 'Le mot de passe ne remplit pas toutes les conditions ci-dessus.',
  currentPassword: 'Entrez votre mot de passe actuel.',
  firstName: 'Entrez votre ou vos prénoms.',
  lastName: 'Entrez votre nom.',
  code: 'Entrez le code à 6 chiffres reçu par e-mail.',
  email: 'Entrez une adresse e-mail valide, par exemple awa@exemple.com.',
  identifier: 'Entrez votre numéro (par exemple 01 97 00 00 01) ou votre adresse e-mail.',
  confirmPassword: 'Les deux mots de passe ne correspondent pas.',
  name: 'Donnez un nom à la tontine (3 à 80 caractères).',
  contributionAmount:
    'Entrez un montant entier entre 500\u00a0FCFA et 5\u00a0000\u00a0000\u00a0FCFA.',
  startDate: 'Choisissez une date de début.',
  frequency: 'Choisissez un intervalle de 1 à 31 jours, 1 à 12 semaines ou 1 à 12 mois.',
  payoutOrderMode: 'Choisissez un ordre de passage.',
  gracePeriodDays: 'Le délai de grâce doit rester plus court qu’un tour (14 jours au plus).',
  method: 'Choisissez un moyen de paiement.',
  reference: 'La référence fait au plus 64 caractères.',
  reason: 'Expliquez le rejet en 3 à 280 caractères.',
};

/** The French message for an invalid field, by its name (the API's field path, last part). */
export const fieldMessageFr = (field: string): string =>
  fieldMessagesFr[field] ?? 'Valeur invalide.';
