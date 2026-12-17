import { formatPhone, loginIdentifierSchema } from '@cauri/contracts';
import Link from 'next/link';
import { requestPasswordReset, resetPassword } from '@/app/actions/auth';
import { SubmitButton } from '@/components/client';
import { ActionForm, ResetPasswordForm, ResetRequestForm } from '@/components/forms';
import { BackIcon } from '@/components/icons';
import { CauriMark } from '@/components/ui';

export const metadata = { title: 'Mot de passe oublié' };

/**
 * Forgotten password, in two steps on the same page: the account's email
 * address (or number), then (with `?compte=`) the one-time code received by
 * email and the new password. `?numero=` is still read, for older emails.
 */
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { compte, numero } = await searchParams;
  const typed = typeof compte === 'string' ? compte : typeof numero === 'string' ? numero : '';
  const parsed = loginIdentifierSchema.safeParse(typed);
  const account = parsed.success ? parsed.data : null;
  // What the person typed, sent again with the code.
  const identifier = account === null ? '' : typed.trim();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center gap-6 px-5 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <CauriMark size={56} />
        <h1 className="m-0 text-2xl font-extrabold tracking-tight">Mot de passe oublié</h1>
        <p className="label text-base">
          {account === null ? (
            'Entrez l’adresse e-mail de votre compte : nous y envoyons un code à 6 chiffres pour choisir un nouveau mot de passe.'
          ) : account.kind === 'email' ? (
            <>
              Si un compte Cauri utilise{' '}
              <strong className="text-ink [overflow-wrap:anywhere]">{account.value}</strong>, un
              code à 6 chiffres vient d’y être envoyé. Pensez à regarder dans les courriers
              indésirables.
            </>
          ) : (
            <>
              Si le compte du{' '}
              <strong className="whitespace-nowrap text-ink">{formatPhone(account.value)}</strong> a
              une adresse e-mail confirmée, un code à 6 chiffres vient d’y être envoyé. Pensez à
              regarder dans les courriers indésirables.
            </>
          )}
        </p>
      </div>

      <div className="card gap-5 p-5">
        {account === null ? (
          <ResetRequestForm action={requestPasswordReset} />
        ) : (
          <ResetPasswordForm action={resetPassword} identifier={identifier} />
        )}
      </div>

      {account !== null && (
        <div className="flex flex-col items-center gap-1">
          <ActionForm action={requestPasswordReset} className="flex flex-col items-center">
            <input type="hidden" name="identifier" value={identifier} />
            <input type="hidden" name="resend" value="1" />
            <SubmitButton
              className="btn min-h-11 bg-transparent px-3 text-[15px] text-brand hover:bg-brand-soft"
              pendingLabel="Envoi…"
            >
              Renvoyer un code
            </SubmitButton>
          </ActionForm>
          <Link
            href="/mot-de-passe-oublie"
            className="inline-flex min-h-11 items-center text-[15px] font-semibold"
          >
            {account.kind === 'email' ? 'Changer d’adresse' : 'Changer de numéro'}
          </Link>
        </div>
      )}

      <Link
        href="/connexion"
        className="inline-flex min-h-11 items-center justify-center gap-1 text-[15px] font-semibold no-underline"
      >
        <BackIcon size={18} />
        Retour à la connexion
      </Link>
    </main>
  );
}
