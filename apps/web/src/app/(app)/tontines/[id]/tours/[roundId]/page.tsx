import type { Contribution } from '@cauri/contracts';
import { formatDateFr, formatFcfa, formatInstantFr, paymentMethodLabelsFr } from '@cauri/contracts';
import { randomUUID } from 'node:crypto';
import type { Route } from 'next';
import Link from 'next/link';
import { confirmDeclaration, recordPayment, rejectDeclaration } from '@/app/actions/payments';
import { SubmitButton } from '@/components/client';
import { ActionForm, ReviewButtons } from '@/components/forms';
import { BackIcon, CashIcon } from '@/components/icons';
import { PayoutSection, RoundBadge, RoundCounts, RoundProgress } from '@/components/round';
import { Avatar, Pill } from '@/components/ui';
import { getMemberAvatars, getRound, getRounds, getTontine } from '@/lib/data';
import { contributionBadge, dueIn } from '@/lib/format';

export async function generateMetadata({ params }: { params: Promise<{ roundId: string }> }) {
  const { roundId } = await params;
  return { title: `Tour ${(await getRound(roundId)).number}` };
}

function History({ contribution }: { contribution: Contribution }) {
  if (contribution.declarations.length === 0) {
    return <p className="label">Aucun paiement déclaré.</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {contribution.declarations.map((declaration) => {
        const rejected = declaration.status === 'REJECTED';
        return (
          <li key={declaration.id} className="flex flex-col text-[13px]">
            <span className={rejected ? 'text-muted' : ''}>
              {paymentMethodLabelsFr[declaration.method]}
              {declaration.reference ? ` · réf. ${declaration.reference}` : ''} · déclaré le{' '}
              {formatInstantFr(declaration.declaredAt)}
              {declaration.declaredLate && ' (en retard)'}
            </span>
            {declaration.status === 'CONFIRMED' && declaration.reviewedAt && (
              <span className="text-ok">
                Confirmé le {formatInstantFr(declaration.reviewedAt)}
                {declaration.reviewedBy ? ` par ${declaration.reviewedBy.displayName}` : ''}
              </span>
            )}
            {rejected && (
              <span className="font-medium text-late">
                Déclaration rejetée : « {declaration.rejectionReason} »
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Confirm or reject a declaration, or record cash, right where the payment is shown. */
function OrganizerActions({ contribution }: { contribution: Contribution }) {
  if (contribution.displayStatus === 'DECLARED') {
    const submitted = contribution.declarations.find((d) => d.status === 'SUBMITTED');
    if (!submitted) return null;
    return (
      <div className="mt-1">
        <ReviewButtons
          confirmAction={confirmDeclaration.bind(null, submitted.id)}
          rejectAction={rejectDeclaration.bind(null, submitted.id)}
        />
      </div>
    );
  }
  if (contribution.displayStatus === 'PENDING' || contribution.displayStatus === 'LATE') {
    return (
      <ActionForm
        action={recordPayment}
        className="mt-1 flex flex-col gap-2"
        confirm={`Enregistrer le paiement de ${contribution.displayName} ? ${formatFcfa(contribution.amountDue)} reçus en espèces, confirmés directement.`}
      >
        <input type="hidden" name="contributionId" value={contribution.id} />
        <input type="hidden" name="idempotencyKey" value={randomUUID()} />
        <SubmitButton className="btn btn-secondary min-h-11" pendingLabel="Enregistrement…">
          <CashIcon size={20} />
          Espèces reçues
        </SubmitButton>
      </ActionForm>
    );
  }
  return null;
}

export default async function RoundPage({
  params,
}: {
  params: Promise<{ id: string; roundId: string }>;
}) {
  const { id, roundId } = await params;
  const [tontine, round, avatars, rounds] = await Promise.all([
    getTontine(id),
    getRound(roundId),
    getMemberAvatars(id),
    getRounds(id),
  ]);
  const myMembershipId = tontine.myMembership.membershipId;
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  // The organizer acts here, as on the review page: cash for the current round
  // or anything due, not for rounds further ahead.
  const current = rounds.find((item) => !item.paidOut);
  const canAct =
    organizer &&
    tontine.status === 'ACTIVE' &&
    !round.paidOut &&
    (round.id === current?.id || round.urgency !== 'UPCOMING');

  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/tontines/${id}/tours` as Route}
        className="tap-link -my-2 gap-1 self-start text-sm font-semibold"
      >
        <BackIcon size={18} />
        Tous les tours
      </Link>
      <section className="card gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="title text-xl">Tour {round.number}</h2>
            <span className="label">
              Échéance {formatDateFr(round.dueDate, { weekday: true })}
              {!round.paidOut && ` · ${dueIn(round.dueDate)}`}
            </span>
          </div>
          <RoundBadge round={round} />
        </div>
        <div className="flex items-center gap-3 rounded-xl bg-canvas p-3">
          <Avatar
            name={round.beneficiary.displayName}
            me={round.beneficiary.membershipId === myMembershipId}
            size={44}
            src={avatars.get(round.beneficiary.membershipId)}
          />
          <div className="flex flex-col">
            <span className="label">Reçoit le pot</span>
            <strong>
              {round.beneficiary.membershipId === myMembershipId
                ? 'Vous'
                : round.beneficiary.displayName}
            </strong>
          </div>
          <span className="amount ml-auto text-lg">{formatFcfa(round.expectedPot)}</span>
        </div>
        <RoundProgress round={round} />
        <RoundCounts counts={round.counts} />
      </section>

      <section aria-labelledby="paiements" className="card">
        <h2 id="paiements" className="title text-lg">
          Paiements des membres
        </h2>
        <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
          {round.contributions.map((contribution) => {
            const badge = contributionBadge(contribution.displayStatus);
            const me = contribution.membershipId === myMembershipId;
            const canDeclare =
              me &&
              (contribution.displayStatus === 'PENDING' || contribution.displayStatus === 'LATE');
            return (
              <li key={contribution.id} className="flex gap-3 py-3">
                <Avatar
                  name={contribution.displayName}
                  me={me}
                  size={36}
                  src={avatars.get(contribution.membershipId)}
                />
                <div className="flex min-w-0 grow flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-baseline gap-1">
                      <strong className="truncate">{contribution.displayName}</strong>
                      {me && <span className="flex-none text-muted">(vous)</span>}
                    </span>
                    <Pill tone={badge.tone}>{badge.label}</Pill>
                  </div>
                  <History contribution={contribution} />
                  {canAct && <OrganizerActions contribution={contribution} />}
                  {canDeclare && (
                    <Link
                      href={`/tontines/${id}/tours/${round.id}/payer` as Route}
                      className="btn btn-primary mt-1"
                    >
                      J’ai payé {formatFcfa(contribution.amountDue)}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="versement" className="card">
        <h2 id="versement" className="title text-lg">
          Versement
        </h2>
        <PayoutSection round={round} organizer={organizer} myMembershipId={myMembershipId} />
      </section>
    </div>
  );
}
