import type { Route } from 'next';
import Link from 'next/link';
import { login, register } from '@/app/actions/auth';
import { AuthForm } from '@/components/forms';
import { CauriMark } from '@/components/ui';
import { safeNextPath } from '@/lib/paths';

export const metadata = { title: 'Connexion' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const mode = params.mode === 'inscription' ? 'register' : 'login';
  const next = safeNextPath(params.suivant);
  const tab = (target: 'login' | 'register') => {
    const query = new URLSearchParams();
    if (target === 'register') query.set('mode', 'inscription');
    if (next !== '/') query.set('suivant', next);
    const search = query.toString();
    return (search ? `/connexion?${search}` : '/connexion') as Route;
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center gap-7 px-5 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <CauriMark size={64} />
        <h1 className="m-0 text-3xl font-extrabold tracking-tight">Cauri</h1>
        <p className="label text-base">Vos tontines, claires pour tout le monde.</p>
      </div>

      <div className="card gap-5 p-5">
        <nav
          aria-label="Connexion ou inscription"
          className="grid grid-cols-2 rounded-xl bg-track p-1"
        >
          {(
            [
              ['login', 'Connexion'],
              ['register', 'Inscription'],
            ] as const
          ).map(([target, label]) => (
            <Link
              key={target}
              href={tab(target)}
              replace
              aria-current={mode === target ? 'page' : undefined}
              className={`flex min-h-11 items-center justify-center rounded-[10px] text-[15px] font-semibold no-underline ${
                mode === target ? 'bg-white text-ink! shadow-sm' : 'text-muted!'
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <AuthForm key={mode} mode={mode} action={mode === 'login' ? login : register} next={next} />
      </div>
      <p className="label text-center">
        Une tontine, c’est de la confiance. Cauri garde la trace de chaque paiement pour que tout le
        monde voie la même chose.
      </p>
      <p className="label text-center">
        <Link href="/a-propos" className="tap-link justify-center">
          À propos, confidentialité et conditions d’utilisation
        </Link>
      </p>
    </main>
  );
}
