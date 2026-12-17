'use client';

import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { CheckIcon, CopyIcon } from './icons';

/**
 * Pending state of the enclosing form, when it is submitted from JavaScript
 * (see `useActionForm`); `useFormStatus` only sees `action`-prop submissions.
 */
export const PendingContext = createContext<boolean | null>(null);

/** Submit button that disables itself while the action runs (no double submit). */
export function SubmitButton({
  children,
  pendingLabel = 'Un instant…',
  className = 'btn btn-primary',
  disabled = false,
  name,
  value,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  const status = useFormStatus();
  const pending = use(PendingContext) ?? status.pending;
  return (
    <button
      type="submit"
      className={className}
      disabled={disabled || pending}
      aria-busy={pending}
      name={name}
      value={value}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

const FLASH_COOKIE = 'cauri_flash';

/**
 * Shows the confirmation left by the last server action, then hides it.
 * `flash` is the raw cookie read by the root layout: "<id>.<message>", the id
 * telling two identical messages apart. The cookie is consumed here.
 */
export function Toaster({ flash }: { flash: string | null }) {
  const [message, setMessage] = useState<string | null>(null);
  const shown = useRef<string | null>(null);

  useEffect(() => {
    if (flash === null || flash === shown.current) return;
    shown.current = flash;
    document.cookie = `${FLASH_COOKIE}=; Max-Age=0; path=/`;
    const separator = flash.indexOf('.');
    setMessage(decodeURIComponent(flash.slice(separator + 1)));
  }, [flash]);

  useEffect(() => {
    if (message === null) return;
    const timer = setTimeout(() => {
      setMessage(null);
    }, 5000);
    return () => {
      clearTimeout(timer);
    };
  }, [message]);

  if (message === null) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-8">
      <div
        role="status"
        className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl bg-ink px-4 py-3.5 text-white shadow-lg"
      >
        <CheckIcon size={22} stroke="#6FD39A" />
        <span className="grow text-[15px]">{message}</span>
      </div>
    </div>
  );
}

export function CopyButton({
  text,
  label = 'Copier',
  copiedLabel = 'Lien copié',
  className = 'btn btn-secondary',
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => {
          setCopied(false);
        }, 2500);
      }}
    >
      {copied ? <CheckIcon size={20} /> : <CopyIcon size={20} />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  );
}

/** Range input that shows its value, for the grace period. */
export function DaysRange({
  name,
  defaultValue,
  max = 14,
}: {
  name: string;
  defaultValue: number;
  /** The value follows a lower maximum, e.g. when rounds get closer together. */
  max?: number;
}) {
  const [chosen, setValue] = useState(defaultValue);
  const value = Math.min(chosen, max);
  return (
    <div className="flex items-center gap-3">
      <input
        id={name}
        name={name}
        type="range"
        min={0}
        max={max}
        value={value}
        onChange={(event) => {
          setValue(Number(event.target.value));
        }}
        className="h-11 flex-1 cursor-pointer accent-brand"
        aria-valuetext={`${value} jours`}
      />
      <span className="amount w-16 text-right">
        {value} {value > 1 ? 'jours' : 'jour'}
      </span>
    </div>
  );
}
