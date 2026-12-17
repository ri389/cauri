import Image from 'next/image';
import type { ReactNode } from 'react';
import { initials, type Tone } from '@/lib/format';

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function Avatar({
  name,
  me = false,
  size = 40,
  src = null,
}: {
  name: string;
  me?: boolean;
  size?: number;
  /** Profile photo URL (see `avatarPath`); initials without one. */
  src?: string | null;
}) {
  if (src) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="avatar object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`avatar ${me ? 'bg-brand! text-white!' : ''}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.35) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** The cauri shell, drawn as a mark. */
export function CauriMark({ size = 34, muted = false }: { size?: number; muted?: boolean }) {
  const stroke = muted ? '#8A9590' : '#0E4D64';
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <ellipse cx="16" cy="16" rx="10" ry="13" fill="#F3E6C8" stroke={stroke} strokeWidth="2" />
      <path d="M16 5.5c-1.6 4.5-1.6 16.5 0 21" stroke={stroke} strokeWidth="2" fill="none" />
      {!muted && (
        <path
          d="M13 10h2M13 14h2M13 18h2M13 22h2M17 10h2M17 14h2M17 18h2M17 22h2"
          stroke={stroke}
          strokeWidth="1.5"
        />
      )}
    </svg>
  );
}

/** Confirmed (green) then declared (amber) shares of a total. */
export function ProgressBar({
  confirmed,
  declared = 0,
  total,
  label,
  thin = false,
  color = 'bg-ok-bright',
}: {
  confirmed: number;
  declared?: number;
  total: number;
  label: string;
  thin?: boolean;
  color?: string;
}) {
  const share = (value: number) => (total > 0 ? Math.min(100, (value / total) * 100) : 0);
  const done = share(confirmed);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(done)}
      className={`flex overflow-hidden rounded-full bg-track ${thin ? 'h-2' : 'h-3'}`}
    >
      <span className={color} style={{ width: `${done}%` }} />
      {declared > 0 && <span className="bg-wait-bright" style={{ width: `${share(declared)}%` }} />}
    </div>
  );
}

/** A label above a value, as in the "Ma situation" grids. */
export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'ok' | 'wait' | 'late';
}) {
  const color = tone ? { ok: 'text-ok', wait: 'text-wait', late: 'text-late' }[tone] : '';
  return (
    <div className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <span className={`amount text-xl ${color}`}>{value}</span>
      {hint && <span className="label">{hint}</span>}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card items-center px-5 py-7 text-center">
      <CauriMark size={56} muted />
      <strong className="text-lg">{title}</strong>
      {children && <span className="label text-sm">{children}</span>}
      {action}
    </div>
  );
}

export function Notice({
  tone,
  title,
  children,
  icon,
}: {
  tone: 'ok' | 'late' | 'wait';
  title: string;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  const styles = {
    ok: 'bg-ok-soft text-ok',
    late: 'bg-late-soft text-late-deep',
    wait: 'bg-wait-soft text-wait-deep',
  }[tone];
  return (
    <div
      className={`flex items-start gap-3 rounded-xl px-3.5 py-3 ${styles}`}
      role={tone === 'late' ? 'alert' : 'status'}
    >
      {icon}
      <div className="flex flex-col">
        <strong>{title}</strong>
        {children && <span className="text-[13px]">{children}</span>}
      </div>
    </div>
  );
}

export function FormError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="m-0 rounded-xl bg-late-soft px-3.5 py-3 text-sm font-semibold text-late-deep"
    >
      {message}
    </p>
  );
}

export function FieldError({ message }: { message?: string | undefined }) {
  if (!message) return null;
  return <span className="text-[13px] font-medium text-late">{message}</span>;
}
