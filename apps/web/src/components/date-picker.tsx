'use client';

import { formatDateFr, MONTHS_FR } from '@cauri/contracts';
import {
  addDays,
  addMonthsClamped,
  compareDates,
  daysInMonth,
  type CalendarDate,
} from '@cauri/domain';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { BackIcon, CalendarIcon, ChevronIcon } from './icons';
import { FieldError } from './ui';

const WEEKDAYS = [
  ['L', 'lundi'],
  ['M', 'mardi'],
  ['M', 'mercredi'],
  ['J', 'jeudi'],
  ['V', 'vendredi'],
  ['S', 'samedi'],
  ['D', 'dimanche'],
] as const;

/** Height kept free under the field before the calendar opens upwards instead. */
const CALENDAR_ROOM_PX = 400;

const asDate = (value: string) => value as CalendarDate;
const firstOfMonth = (date: CalendarDate) => asDate(`${date.slice(0, 8)}01`);
/** 0 for Monday ... 6 for Sunday. */
function weekdayIndex(date: CalendarDate): number {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}
const later = (a: CalendarDate, b: CalendarDate) => (compareDates(a, b) > 0 ? a : b);

/**
 * A date field in the site's style, with a French calendar (weeks start on
 * Monday): the native picker cannot be styled. Keyboard: arrows move by day
 * or week, Page Up/Down by month, Home/End to the week's ends, Enter picks,
 * Escape closes. The value is posted as YYYY-MM-DD through a hidden input.
 */
export function DatePicker({
  name,
  label,
  today,
  min,
  defaultValue = '',
  hint,
  error,
}: {
  name: string;
  label: string;
  /** Today in Benin, from the server: the calendar opens on it. */
  today: string;
  /** Earliest date that can be picked. */
  min?: string;
  defaultValue?: string;
  hint?: string;
  error?: string | undefined;
}) {
  const id = useId();
  const minDate = min === undefined ? undefined : asDate(min);
  const [value, setValue] = useState(defaultValue === '' ? undefined : asDate(defaultValue));
  const [open, setOpen] = useState(false);
  const [upwards, setUpwards] = useState(false);
  const [focused, setFocused] = useState(asDate(today));
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const allowed = (date: CalendarDate) => minDate === undefined || compareDates(date, minDate) >= 0;

  const show = () => {
    const rect = trigger.current?.getBoundingClientRect();
    setUpwards(
      rect !== undefined &&
        window.innerHeight - rect.bottom < CALENDAR_ROOM_PX &&
        rect.top > CALENDAR_ROOM_PX,
    );
    const start = value ?? asDate(today);
    setFocused(minDate ? later(start, minDate) : start);
    moved.current = true;
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const pick = (date: CalendarDate) => {
    if (!allowed(date)) return;
    setValue(date);
    close();
  };

  // Close on a click or tap anywhere else.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  // Keyboard focus follows the focused day (on opening and after each move).
  useEffect(() => {
    if (!open || !moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  });

  const moveTo = (date: CalendarDate) => {
    setFocused(minDate ? later(date, minDate) : date);
    moved.current = true;
  };

  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, () => CalendarDate> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      PageUp: () => addMonthsClamped(focused, -1),
      PageDown: () => addMonthsClamped(focused, 1),
      Home: () => addDays(focused, -weekdayIndex(focused)),
      End: () => addDays(focused, 6 - weekdayIndex(focused)),
    };
    const next = keys[event.key];
    if (next) {
      event.preventDefault();
      moveTo(next());
    }
  };

  // The month shown is the focused day's: leading blanks, then every day.
  const month = firstOfMonth(focused);
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  const lead = weekdayIndex(month);
  const days = Array.from({ length: daysInMonth(year, monthNumber) }, (_, index) =>
    addDays(month, index),
  );
  const cells: (CalendarDate | null)[] = [...Array<null>(lead).fill(null), ...days];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, index) =>
    cells.slice(index * 7, index * 7 + 7),
  );
  const canGoBack = minDate === undefined || compareDates(month, firstOfMonth(minDate)) > 0;
  const title = `${MONTHS_FR[monthNumber - 1] ?? ''} ${String(year)}`;
  const note = error ?? hint;

  return (
    <div ref={root} className="relative flex flex-col gap-1.5">
      <span id={`${id}-label`} className="text-sm font-semibold">
        {label}
      </span>
      <input type="hidden" name={name} value={value ?? ''} />
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={note === undefined ? undefined : `${id}-note`}
        aria-invalid={error !== undefined || undefined}
        onClick={() => {
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            show();
          }
        }}
        className={`input flex cursor-pointer items-center gap-2.5 text-left ${open ? 'border-brand' : ''} ${error ? 'border-late!' : ''}`}
      >
        <CalendarIcon size={20} className="flex-none text-brand" />
        <span id={`${id}-value`} className={`flex-1 truncate ${value ? '' : 'text-faint'}`}>
          {value ? formatDateFr(value, { weekday: true }) : 'Choisir une date'}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={`${label} : choisir une date`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            }
          }}
          className={`absolute left-0 z-30 w-full max-w-[340px] rounded-2xl border border-line bg-white p-3 shadow-[0_12px_32px_rgba(21,32,28,0.14)] ${upwards ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Mois précédent"
              disabled={!canGoBack}
              onClick={() => {
                moveTo(addMonthsClamped(focused, -1));
              }}
              className="flex size-10 items-center justify-center rounded-full text-brand hover:bg-brand-soft disabled:text-field disabled:hover:bg-transparent"
            >
              <BackIcon size={20} />
            </button>
            <h3 aria-live="polite" className="title text-base first-letter:uppercase">
              {title}
            </h3>
            <button
              type="button"
              aria-label="Mois suivant"
              onClick={() => {
                moveTo(addMonthsClamped(focused, 1));
              }}
              className="flex size-10 items-center justify-center rounded-full text-brand hover:bg-brand-soft"
            >
              <ChevronIcon size={20} />
            </button>
          </div>

          <div ref={grid} role="grid" aria-label={title} onKeyDown={onGridKeyDown}>
            <div role="row" className="grid grid-cols-7">
              {WEEKDAYS.map(([short, full]) => (
                <span
                  key={full}
                  role="columnheader"
                  aria-label={full}
                  className="flex h-8 items-center justify-center text-xs font-semibold text-muted"
                >
                  {short}
                </span>
              ))}
            </div>
            {weeks.map((week) => (
              <div key={week.find(Boolean) ?? ''} role="row" className="grid grid-cols-7">
                {week.map((date, index) =>
                  date === null ? (
                    <span key={`blank-${String(index)}`} role="gridcell" />
                  ) : (
                    <span key={date} role="gridcell" className="flex justify-center py-0.5">
                      <button
                        type="button"
                        data-date={date}
                        tabIndex={date === focused ? 0 : -1}
                        disabled={!allowed(date)}
                        aria-label={formatDateFr(date, { weekday: true })}
                        aria-pressed={date === value}
                        aria-current={date === today ? 'date' : undefined}
                        onClick={() => {
                          pick(date);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            pick(date);
                          }
                        }}
                        className={`flex size-10 items-center justify-center rounded-full text-[15px] outline-offset-2 disabled:cursor-default disabled:text-field ${
                          date === value
                            ? 'bg-brand font-bold text-white'
                            : date === today
                              ? 'font-bold text-brand ring-[1.5px] ring-brand-line hover:bg-brand-soft'
                              : 'text-ink hover:bg-brand-soft disabled:hover:bg-transparent'
                        }`}
                      >
                        {Number(date.slice(8))}
                      </button>
                    </span>
                  ),
                )}
              </div>
            ))}
          </div>

          {allowed(asDate(today)) && (
            <div className="mt-2 flex justify-end border-t border-line pt-2">
              <button
                type="button"
                onClick={() => {
                  pick(asDate(today));
                }}
                className="rounded-full px-3 py-1.5 text-sm font-semibold text-brand hover:bg-brand-soft"
              >
                Aujourd’hui
              </button>
            </div>
          )}
        </div>
      )}

      {note !== undefined &&
        (error !== undefined ? (
          <span id={`${id}-note`}>
            <FieldError message={error} />
          </span>
        ) : (
          <span id={`${id}-note`} className="label font-normal">
            {hint}
          </span>
        ))}
    </div>
  );
}
