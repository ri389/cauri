import { formatDateFr, formatFcfa } from '@cauri/contracts';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { declarePayment } from '@/app/actions/payments';
import { PaymentForm } from '@/components/forms';
import { CloseIcon } from '@/components/icons';
import { getRound, getTontine } from '@/lib/data';
import { dueIn } from '@/lib/format';

export const metadata = { title: 'Déclarer un paiement' };

export default async function DeclarePage({
  params,
}: {
  params: Promise<{ id: string; roundId: string }>;
}) {
  const { id, roundId } = await params;
  const [tontine, round] = await Promise.all([getTontine(id), getRound(roundId)]);
  const back = `/tontines/${id}`;
  const mine = round.contributions.find(
    (c) => c.membershipId === tontine.myMembership.membershipId,
  );
  // Already declared or paid (e.g. a second tab): nothing to do here.
  if (!mine || mine.displayStatus === 'CONFIRMED' || mine.displayStatus === 'DECLARED') {
    redirect(back);
  }
  const late = mine.displayStatus === 'LATE';

  return (
    <section
      aria-labelledby="declarer"
      className="card mx-auto w-full max-w-[520px] gap-4 p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col">
          <h2 id="declarer" className="title text-xl">
            Déclarer mon paiement
          </h2>
          <span className="label">
            Tour {round.number} · pour {round.beneficiary.displayName}
          </span>
        </div>
        <Link href={back} aria-label="Fermer" className="btn btn-neutral min-h-11 px-2.5">
          <CloseIcon size={20} />
        </Link>
      </div>
      <div className="rounded-xl bg-canvas p-3.5">
        <p className="big-amount">{formatFcfa(mine.amountDue)}</p>
        <p className={`m-0 text-sm ${late ? 'font-semibold text-late' : 'text-muted'}`}>
          Échéance {formatDateFr(round.dueDate)} · {dueIn(round.dueDate)}
        </p>
      </div>
      <p className="label text-sm">
        Payez d’abord l’organisateur·rice (espèces ou Mobile Money), puis déclarez-le ici. Le
        paiement sera « En attente » jusqu’à sa confirmation.
      </p>
      <PaymentForm
        action={declarePayment.bind(null, { contributionId: mine.id, back })}
        idempotencyKey={randomUUID()}
        submitLabel={`Déclarer ${formatFcfa(mine.amountDue)}`}
      />
    </section>
  );
}
