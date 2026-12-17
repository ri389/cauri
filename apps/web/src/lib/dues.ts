import type { MyDue } from '@cauri/contracts';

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
    .toSorted((a, b) => a.dueDate.localeCompare(b.dueDate) || a.roundNumber - b.roundNumber);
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
