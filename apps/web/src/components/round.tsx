import type { RoundDetail, RoundSummary } from '@cauri/contracts';
import { formatDateFr, formatFcfa, formatInstantFr, paymentMethodLabelsFr } from '@cauri/contracts';
import { randomUUID } from 'node:crypto';
import type { Route } from 'next';
import Link from 'next/link';
import { recordPayout } from '@/app/actions/payments';
import { contributionBadge, dueIn, urgencyBadge } from '@/lib/format';
import { PaymentForm } from './forms';
import { CashIcon, CheckIcon, ChevronIcon } from './icons';
import { Avatar, Pill, ProgressBar } from './ui';

/** "3 payés · 1 en attente · 1 en retard · 1 à payer", omitting zeros. */
export function RoundCounts({ counts }: { counts: RoundSummary['counts'] }) {
  const parts = [
    { count: counts.CONFIRMED, label: 'payés', dot: 'bg-ok-bright' },
    { count: counts.DECLARED, label: 'en attente', dot: 'bg-wait-bright' },
    { count: counts.LATE, label: 'en retard', dot: 'bg-late-dot' },
    { count: counts.PENDING, label: 'à payer', dot: 'bg-field' },
  ].filter((part) => part.count > 0);
  return (
    <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-muted">
      {parts.map((part) => (
        <span key={part.label} className="inline-flex items-center gap-1.5">
          <span className={`size-2 rounded-full ${part.dot}`} aria-hidden="true" />
          <strong className="text-ink">{part.count}</strong> {part.label}
        </span>
      ))}
    </p>
  );
}

export function RoundProgress({ round }: { round: RoundSummary }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>
          <strong className="amount">{formatFcfa(round.collectedAmount)}</strong>{' '}
          <span className="text-muted">sur {formatFcfa(round.expectedPot)}</span>
        </span>
        {round.declaredAmount > 0 && (
          <span className="text-[13px] text-wait">
            + {formatFcfa(round.declaredAmount)} déclarés
          </span>
        )}
      </div>
      <ProgressBar
        confirmed={round.collectedAmount}
        declared={round.declaredAmount}
        total={round.expectedPot}
        label={`Tour ${round.number} : montant confirmé`}
      />
    </div>
  );
}

/** Status of a round, as one pill. */
export function RoundBadge({ round }: { round: RoundSummary }) {
  if (round.paidOut) return <Pill tone="ok">Pot versé</Pill>;
  if (round.fullyConfirmed) return <Pill tone="info">Prêt à verser</Pill>;
  const badge = urgencyBadge(round.urgency);
  return <Pill tone={badge.tone}>{badge.label}</Pill>;
}

/** Who has paid in a round. */
export function ContributionList({
  round,
  myMembershipId,
  avatars,
}: {
  round: RoundDetail;
  myMembershipId: string;
  /** Profile photo URLs by membership id. */
  avatars: ReadonlyMap<string, string | null>;
}) {
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
      {round.contributions.map((contribution) => {
        const badge = contributionBadge(contribution.displayStatus);
        const me = contribution.membershipId === myMembershipId;
        return (
          <li key={contribution.id} className="flex items-center gap-3 py-2.5">
            <Avatar
              name={contribution.displayName}
              me={me}
              size={36}
              src={avatars.get(contribution.membershipId)}
            />
            <span className="flex min-w-0 grow items-baseline gap-1">
              <span className="truncate">{contribution.displayName}</span>
              {me && <span className="flex-none text-muted">(vous)</span>}
            </span>
            <Pill tone={badge.tone}>{badge.label}</Pill>
          </li>
        );
      })}
    </ul>
  );
}

/** Payout of a round: done, possible (organizer), or not yet. */
export function PayoutSection({
  round,
  organizer,
  myMembershipId,
}: {
  round: RoundDetail;
  organizer: boolean;
  myMembershipId: string;
}) {
  const toMe = round.beneficiary.membershipId === myMembershipId;
  if (round.payout) {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-ok-soft px-3.5 py-3 text-ok">
        <CheckIcon size={22} />
        <div className="flex flex-col text-sm">
          <strong>
            {toMe
              ? `Pot de ${formatFcfa(round.payout.amount)} versé : vous l’avez reçu`
              : `Pot de ${formatFcfa(round.payout.amount)} versé à ${round.beneficiary.displayName}`}
          </strong>
          <span>
            le {formatInstantFr(round.payout.paidAt)} · {paymentMethodLabelsFr[round.payout.method]}
            {round.payout.reference ? ` · réf. ${round.payout.reference}` : ''}
          </span>
        </div>
      </div>
    );
  }
  if (!organizer) {
    return (
      <p className="label">
        {toMe ? 'Le pot vous sera versé' : `Le pot sera versé à ${round.beneficiary.displayName}`}{' '}
        quand tous les paiements seront confirmés.
      </p>
    );
  }
  if (!round.fullyConfirmed) {
    return (
      <div className="flex flex-col gap-1.5">
        <button type="button" className="btn btn-primary" disabled>
          <CashIcon size={20} />
          Verser le pot
        </button>
        <p className="label text-center">
          Possible quand les paiements de tous les membres sont confirmés.
        </p>
      </div>
    );
  }
  return (
    <details className="rounded-xl border border-brand-line bg-brand-soft p-3.5">
      <summary className="cursor-pointer font-semibold text-brand">
        Verser {formatFcfa(round.expectedPot)} à {round.beneficiary.displayName}
      </summary>
      <div className="mt-3">
        <PaymentForm
          action={recordPayout.bind(null, round.id)}
          idempotencyKey={randomUUID()}
          submitLabel={`Confirmer le versement de ${formatFcfa(round.expectedPot)}`}
          hint="À faire une fois l’argent remis au bénéficiaire. Ce versement ne pourra pas être annulé."
        />
      </div>
    </details>
  );
}

/**
 * What the signed-in member has to do in this round, at the top of the card:
 * the main action of a member is not buried under the list of payments.
 */
function MyPayment({
  round,
  tontineId,
  myMembershipId,
}: {
  round: RoundDetail;
  tontineId: string;
  myMembershipId: string;
}) {
  const mine = round.contributions.find((c) => c.membershipId === myMembershipId);
  if (!mine || mine.displayStatus === 'CONFIRMED') return null;
  if (mine.displayStatus === 'DECLARED') {
    return (
      <p className="m-0 rounded-xl bg-wait-soft px-3.5 py-3 text-sm text-wait-deep">
        <strong>Votre paiement est déclaré.</strong> Il attend la confirmation de
        l’organisateur·rice.
      </p>
    );
  }
  const late = mine.displayStatus === 'LATE';
  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-3.5 ${
        late ? 'border-late-line bg-late-soft' : 'border-brand-line bg-brand-soft'
      }`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-sm font-semibold ${late ? 'text-late-deep' : 'text-brand'}`}>
          Votre paiement · {dueIn(round.dueDate)}
        </span>
        <span className="amount text-lg">{formatFcfa(mine.amountDue)}</span>
      </div>
      <Link
        href={`/tontines/${tontineId}/tours/${round.id}/payer` as Route}
        className="btn btn-primary"
      >
        J’ai payé le tour {round.number}
      </Link>
    </div>
  );
}

/** The current round card of the dashboard. */
export function CurrentRoundCard({
  round,
  roundsTotal,
  tontineId,
  myMembershipId,
  organizer,
  avatars,
}: {
  round: RoundDetail;
  roundsTotal: number;
  tontineId: string;
  myMembershipId: string;
  organizer: boolean;
  avatars: ReadonlyMap<string, string | null>;
}) {
  return (
    <section aria-labelledby="tour-en-cours" className="card gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col">
          <h2 id="tour-en-cours" className="title text-lg">
            Tour {round.number} sur {roundsTotal}
          </h2>
          <span className="label">
            Échéance {formatDateFr(round.dueDate)} · {dueIn(round.dueDate)}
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
      <MyPayment round={round} tontineId={tontineId} myMembershipId={myMembershipId} />
      <RoundProgress round={round} />
      <RoundCounts counts={round.counts} />
      <ContributionList round={round} myMembershipId={myMembershipId} avatars={avatars} />
      <PayoutSection round={round} organizer={organizer} myMembershipId={myMembershipId} />
      <Link
        href={`/tontines/${tontineId}/tours/${round.id}` as Route}
        className="tap-link -my-2 gap-1 self-start text-sm font-semibold"
      >
        Détail du tour {round.number}
        <ChevronIcon size={18} />
      </Link>
    </section>
  );
}
