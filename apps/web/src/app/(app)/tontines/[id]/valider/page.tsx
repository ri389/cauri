import { formatDateFr, formatFcfa, formatInstantFr, paymentMethodLabelsFr } from '@cauri/contracts';
import { randomUUID } from 'node:crypto';
import type { Route } from 'next';
import { redirect } from 'next/navigation';
import { confirmDeclaration, recordPayment, rejectDeclaration } from '@/app/actions/payments';
import { SubmitButton } from '@/components/client';
import { ActionForm, ReviewButtons } from '@/components/forms';
import { CashIcon, CheckIcon } from '@/components/icons';
import { Avatar, EmptyState, Pill } from '@/components/ui';
import {
  getMemberAvatars,
  getPendingDeclarations,
  getRound,
  getRounds,
  getTontine,
} from '@/lib/data';

export const metadata = { title: 'Paiements à valider' };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tontine = await getTontine(id);
  if (tontine.myMembership.role !== 'ORGANIZER' || tontine.status !== 'ACTIVE') {
    redirect(`/tontines/${id}` as Route);
  }
  const [pending, rounds, avatars] = await Promise.all([
    getPendingDeclarations(id),
    getRounds(id),
    getMemberAvatars(id),
  ]);

  // Cash can be recorded for the current round and anything due or overdue,
  // not for rounds further ahead.
  const current = rounds.find((round) => !round.paidOut);
  const open = rounds.filter(
    (round) =>
      !round.paidOut &&
      (round === current || round.urgency !== 'UPCOMING' || round.counts.LATE > 0),
  );
  const unpaid = (await Promise.all(open.map((round) => getRound(round.id))))
    .flatMap((round) => round.contributions)
    .filter((c) => c.displayStatus === 'PENDING' || c.displayStatus === 'LATE');

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
      <section aria-labelledby="a-valider" className="flex flex-col gap-3">
        <h2 id="a-valider" className="title text-lg">
          Déclarations à vérifier
        </h2>
        {pending.length === 0 ? (
          <EmptyState title="Tout est à jour">
            Aucun paiement n’attend votre confirmation.
          </EmptyState>
        ) : (
          pending.map(({ declaration, displayName, roundNumber, dueDate, membershipId }) => (
            <article key={declaration.id} className="card gap-3">
              <div className="flex items-start gap-3">
                <Avatar name={displayName} size={40} src={avatars.get(membershipId)} />
                <div className="flex min-w-0 grow flex-col">
                  <strong>{displayName}</strong>
                  <span className="label">
                    Tour {roundNumber} · échéance {formatDateFr(dueDate)}
                  </span>
                </div>
                {declaration.declaredLate && <Pill tone="late">En retard</Pill>}
              </div>
              <p className="big-amount text-2xl">{formatFcfa(declaration.amount)}</p>
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted">Moyen</dt>
                <dd className="m-0 font-medium">{paymentMethodLabelsFr[declaration.method]}</dd>
                {declaration.reference && (
                  <>
                    <dt className="text-muted">Référence</dt>
                    <dd className="m-0 font-mono">{declaration.reference}</dd>
                  </>
                )}
                <dt className="text-muted">Déclaré le</dt>
                <dd className="m-0">{formatInstantFr(declaration.declaredAt)}</dd>
              </dl>
              <p className="label">Vérifiez que vous avez bien reçu l’argent avant de confirmer.</p>
              <ReviewButtons
                confirmAction={confirmDeclaration.bind(null, declaration.id)}
                rejectAction={rejectDeclaration.bind(null, declaration.id)}
              />
            </article>
          ))
        )}
      </section>

      <section aria-labelledby="especes" className="card">
        <div className="flex items-center gap-2">
          <CashIcon size={22} className="text-brand" />
          <h2 id="especes" className="title text-lg">
            Paiement reçu en main propre ?
          </h2>
        </div>
        {unpaid.length === 0 ? (
          <p className="label flex items-center gap-2 text-sm">
            <CheckIcon size={18} /> Aucun paiement en attente pour le moment.
          </p>
        ) : (
          <ActionForm action={recordPayment}>
            <input type="hidden" name="idempotencyKey" value={randomUUID()} />
            <label className="field">
              Membre et tour
              <select name="contributionId" className="input font-normal" defaultValue="" required>
                <option value="" disabled>
                  Choisir…
                </option>
                {unpaid.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} · tour {c.roundNumber} · {formatFcfa(c.amountDue)}
                    {c.displayStatus === 'LATE' ? ' (en retard)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p className="label">Le paiement est enregistré en espèces et confirmé directement.</p>
            <SubmitButton className="btn btn-secondary" pendingLabel="Enregistrement…">
              Enregistrer un paiement en espèces
            </SubmitButton>
          </ActionForm>
        )}
      </section>
    </div>
  );
}
