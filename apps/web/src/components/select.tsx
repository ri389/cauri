'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { CheckIcon, ChevronIcon } from './icons';

export interface SelectOption {
  value: string;
  label: string;
  /** Second line, in a lighter tone. */
  description?: string;
  /** Short status shown at the end of the line, e.g. "En retard". */
  badge?: { label: string; tone: 'late' | 'wait' };
}

const BADGE_TONES = {
  late: 'bg-late-soft text-late',
  wait: 'bg-wait-soft text-wait',
} as const;

/** Height kept free under the field before the list opens upwards instead. */
const LIST_ROOM_PX = 300;

/**
 * A dropdown in the site's style: the native list cannot be styled. It follows
 * the ARIA "select-only combobox" pattern (arrows, Home/End, Enter, Escape,
 * type-ahead) and posts its value through a hidden input, like a <select>.
 */
export function Select({
  name,
  options,
  value: controlled,
  defaultValue = '',
  onChange,
  placeholder = 'Choisir…',
  label,
  ariaLabel,
  invalid = false,
  className = '',
}: {
  name: string;
  options: readonly SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  /** Visible label, above the field. */
  label?: ReactNode;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
  invalid?: boolean;
  className?: string;
}) {
  const id = useId();
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const value = controlled ?? uncontrolled;
  // A value that left the list (e.g. a payment just recorded) is no longer selected.
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = options[selectedIndex];

  const [open, setOpen] = useState(false);
  const [upwards, setUpwards] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const optionId = (index: number) => `${id}-option-${String(index)}`;

  const show = (index = Math.max(selectedIndex, 0)) => {
    const rect = button.current?.getBoundingClientRect();
    setUpwards(
      rect !== undefined &&
        window.innerHeight - rect.bottom < LIST_ROOM_PX &&
        rect.top > LIST_ROOM_PX,
    );
    setActive(index);
    setOpen(true);
  };

  const choose = (index: number) => {
    const option = options[index];
    if (option) {
      setUncontrolled(option.value);
      onChange?.(option.value);
    }
    setOpen(false);
    button.current?.focus();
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

  // Keep the highlighted option in view while moving with the keyboard.
  useEffect(() => {
    if (open)
      list.current
        ?.querySelector(`#${CSS.escape(optionId(active))}`)
        ?.scrollIntoView({ block: 'nearest' });
  });

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const move = (index: number) => {
      event.preventDefault();
      if (open) setActive(Math.min(Math.max(index, 0), last));
      else show(Math.min(Math.max(index, 0), last));
    };
    switch (event.key) {
      case 'ArrowDown':
        move(open ? active + 1 : Math.max(selectedIndex, 0));
        return;
      case 'ArrowUp':
        move(open ? active - 1 : Math.max(selectedIndex, 0));
        return;
      case 'Home':
        move(0);
        return;
      case 'End':
        move(last);
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (open) choose(active);
        else show();
        return;
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
    }
    // Type-ahead: jump to the first option starting with the letters typed.
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + event.key;
      typed.current = { text, at: now };
      const match = options.findIndex((option) =>
        option.label.toLocaleLowerCase('fr').startsWith(text.toLocaleLowerCase('fr')),
      );
      if (match >= 0) {
        if (open) setActive(match);
        else show(match);
      }
    }
  };

  return (
    <div ref={root} className={`relative flex flex-col gap-1.5 ${className}`}>
      {label !== undefined && (
        <span id={`${id}-label`} className="text-sm font-semibold">
          {label}
        </span>
      )}
      <input type="hidden" name={name} value={selected?.value ?? ''} />
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-labelledby={label !== undefined ? `${id}-label` : undefined}
        aria-label={label === undefined ? ariaLabel : undefined}
        aria-invalid={invalid || undefined}
        onClick={() => {
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={onKeyDown}
        className={`input flex cursor-pointer items-center gap-2 text-left ${open ? 'border-brand' : ''} ${invalid ? 'border-late!' : ''}`}
      >
        <span className={`min-w-0 flex-1 truncate ${selected ? '' : 'text-faint'}`}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronIcon
          size={18}
          className={`flex-none text-muted transition-transform duration-150 ${open ? '-rotate-90' : 'rotate-90'}`}
        />
      </button>
      <ul
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-labelledby={label !== undefined ? `${id}-label` : undefined}
        aria-label={label === undefined ? ariaLabel : undefined}
        hidden={!open}
        className={`absolute right-0 left-0 z-30 m-0 max-h-72 list-none overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-[0_12px_32px_rgba(21,32,28,0.14)] ${upwards ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
      >
        {options.map((option, index) => {
          const isSelected = index === selectedIndex;
          return (
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={isSelected}
              onPointerMove={() => {
                setActive(index);
              }}
              onClick={() => {
                choose(index);
              }}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${index === active ? 'bg-brand-soft' : ''} ${isSelected ? 'font-semibold text-brand' : 'text-ink'}`}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{option.label}</span>
                {option.description !== undefined && (
                  <span className="truncate text-sm font-normal text-muted">
                    {option.description}
                  </span>
                )}
              </span>
              {option.badge && (
                <span
                  className={`flex-none rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE_TONES[option.badge.tone]}`}
                >
                  {option.badge.label}
                </span>
              )}
              <CheckIcon
                size={18}
                className={`flex-none ${isSelected ? 'text-brand' : 'invisible'}`}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
