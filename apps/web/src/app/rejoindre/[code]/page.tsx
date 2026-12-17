import { formatDateFr, formatFcfa, frequencyLabelFr } from '@cauri/contracts';
import type { Route } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { acceptInvitation } from '@/app/actions/tontines';
import { SubmitButton } from '@/components/client';
import { ActionForm } from '@/components/forms';
import { CauriMark, EmptyState } from '@/components/ui';
import { getInvitationPreview } from '@/lib/data';
import { loginPath } from '@/lib/paths';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '@/lib/session-cookies';

export const metadata = { title: 'Invitation' };

export default async function InvitationPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [preview, jar] = await Promise.all([getInvitationPreview(code), cookies()]);
  // A cookie cleared by the proxy is still listed, with an empty value.
  const signedIn = [ACCESS_COOKIE, REFRESH_COOKIE].some((name) => Boolean(jar.get(name)?.value));
  const here = `/rejoindre/${code}`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center gap-6 px-5 py-10">
      <Link
        href="/"
        className="flex min-h-11 items-center justify-center gap-2 text-ink! no-underline"
      >
        <CauriMark size={36} />
        <span className="text-xl font-extrabold tracking-tight">Cauri</span>
      </Link>

      {preview === null ? (
        <EmptyState
          title="Ce lien ne fonctionne plus"
          action={
            <Link href="/" className="btn btn-secondary mt-2">
              Aller à l’accueil
            </Link>
          }
        >
          Il a peut-être été remplacé, ou la liste des membres est fermée. Demandez un nouveau lien
          à l’organisateur·rice.
        </EmptyState>
      ) : (
        <div className="card gap-5 p-5">
          <div className="flex flex-col gap-1 text-center">
            <p className="label text-[15px]">
              <strong className="text-ink">{preview.tontine.organizerName}</strong> vous invite à
              rejoindre
            </p>
            <h1 className="title text-2xl">{preview.tontine.name}</h1>
          </div>
          <dl className="m-0 grid grid-cols-2 gap-3">
            {[
              ['Montant par tour', formatFcfa(preview.tontine.contributionAmount)],
              ['Fréquence', frequencyLabelFr(preview.tontine.frequency)],
              ['Début', formatDateFr(preview.tontine.startDate)],
              ['Membres', String(preview.tontine.memberCount)],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col gap-1 rounded-xl bg-canvas p-3">
                <dt className="label">{label}</dt>
                <dd className="amount m-0">{value}</dd>
              </div>
            ))}
          </dl>
          {signedIn ? (
            <ActionForm action={acceptInvitation.bind(null, code)}>
              <SubmitButton pendingLabel="Un instant…">Rejoindre la tontine</SubmitButton>
            </ActionForm>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                href={`/connexion?mode=inscription&suivant=${encodeURIComponent(here)}` as Route}
                className="btn btn-primary"
              >
                Créer mon compte pour rejoindre
              </Link>
              <Link href={loginPath(here)} className="btn btn-secondary">
                J’ai déjà un compte
              </Link>
            </div>
          )}
          <p className="label text-center">
            En rejoignant, vous vous engagez à verser le montant à chaque tour. Chaque paiement est
            confirmé par l’organisateur·rice et visible de tous.
          </p>
        </div>
      )}
    </main>
  );
}
