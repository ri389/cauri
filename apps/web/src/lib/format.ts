import {
  contributionStatusLabelsFr,
  formatDueInFr,
  tontineStatusLabelsFr,
  urgencyLabelsFr,
} from '@cauri/contracts';
import {
  calendarDateAt,
  daysBetween,
  type CalendarDate,
  type ContributionDisplayStatus,
  type TontineStatus,
  type Urgency,
} from '@cauri/domain';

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

/**
 * The API stores one display name; the profile edits it as first name + last
 * name. The first word is the first name, the rest the last name.
 */
export function splitName(displayName: string): { firstName: string; lastName: string } {
  const [firstName = '', ...rest] = displayName.trim().split(/\s+/);
  return { firstName, lastName: rest.join(' ') };
}

export function joinName(firstName: string, lastName: string): string {
  return [firstName, lastName]
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join(' ');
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
