'use client';

import { useId, useRef, useState } from 'react';

/**
 * A one-time code typed in separate boxes, one per digit.
 *
 * One real input (transparent, laid over the boxes) holds the value: pasting
 * the whole code, the phone's "code from email/SMS" suggestion, backspace and
 * screen readers all work as with a plain field. The boxes only draw it.
 */
export function PinInput({
  name,
  label,
  length,
  hint,
  error,
  autoFocus,
}: {
  name: string;
  label: string;
  length: number;
  hint?: string | undefined;
  error?: string | undefined;
  autoFocus?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const note = error ?? hint;
  // The box the next digit goes in (the last one once the code is complete).
  const current = Math.min(value.length, length - 1);

  // Typing always continues at the end, like the boxes show.
  const caretToEnd = () => {
    const field = input.current;
    if (field) field.setSelectionRange(field.value.length, field.value.length);
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {/* While the input has focus (focus-within, so also before hydration), the current box lights up. */}
      <div className="group relative">
        <div className="flex items-center gap-2" aria-hidden="true">
          {Array.from({ length }, (_, index) => {
            const digit = value[index];
            const isCurrent = index === current;
            const tone = error
              ? 'border-late bg-late-soft/40'
              : digit !== undefined
                ? 'border-brand-line bg-brand-soft/60'
                : 'border-field/70 bg-white';
            const lit = isCurrent
              ? error
                ? 'group-focus-within:ring-4 group-focus-within:ring-late/15'
                : 'group-focus-within:border-brand group-focus-within:bg-white group-focus-within:ring-4 group-focus-within:ring-brand/15'
              : '';
            return (
              <div
                key={index}
                className={`flex h-[52px] min-w-0 flex-1 items-center justify-center rounded-xl border-[1.5px] border-solid transition-[border-color,box-shadow,background-color] duration-150 ${tone} ${lit}`}
              >
                {digit !== undefined ? (
                  <span
                    key={digit}
                    className="text-2xl font-bold text-ink tabular-nums motion-safe:animate-[pin-pop_160ms_ease-out]"
                  >
                    {digit}
                  </span>
                ) : (
                  <>
                    <span
                      className={`size-2 rounded-full bg-field/45 ${isCurrent ? 'group-focus-within:hidden' : ''}`}
                    />
                    {isCurrent && (
                      <span className="hidden h-6 w-0.5 rounded-full bg-brand group-focus-within:block motion-safe:animate-[pin-caret_1s_steps(1)_infinite]" />
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        <input
          ref={input}
          id={id}
          name={name}
          value={value}
          onChange={(event) => {
            setValue(event.target.value.replace(/\D/g, '').slice(0, length));
          }}
          onFocus={caretToEnd}
          onSelect={caretToEnd}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern={`\\d{${length}}`}
          maxLength={length}
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          autoFocus={autoFocus}
          required
          className="absolute inset-0 h-full w-full cursor-text border-0 bg-transparent text-base text-transparent caret-transparent opacity-0 outline-none selection:bg-transparent"
        />
      </div>
      {error ? (
        <span id={`${id}-note`} className="text-[13px] font-medium text-late">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-note`} className="label font-normal">
            {hint}
          </span>
        )
      )}
    </div>
  );
}
