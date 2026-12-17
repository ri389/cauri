import { formatDateFr, formatFcfa, frequencyLabelFr, roleLabelsFr } from '@cauri/contracts';
import type { Route } from 'next';
import Link from 'next/link';
import { ChevronIcon, PlusIcon, ReviewIcon } from '@/components/icons';
import { EmptyState, Pill } from '@/components/ui';
import { getMe, getMyDashboard, getMyTontines } from '@/lib/data';
import { selectDues } from '@/lib/dues';
import { contributionBadge, daysUntil, dueIn, firstName, plural, tontineBadge } from '@/lib/format';

export const metadata = { title: 'Accueil' };

export default async function HomePage() {
  const [me, dashboard, tontines] = await Promise.all([getMe(), getMyDashboard(), getMyTontines()]);
  const { shown: dues, later } = selectDues(dashboard.dues);

  return (
    <>
      <h1 className="title text-2xl">Bonjour, {firstName(me.firstName)}</h1>

      {dashboard.pendingReviews.map((review) => (
        <div
          key={review.tontineId}
          className="flex items-center gap-3 rounded-2xl border border-wait-line bg-wait-soft px-4 py-3 text-wait-deep"
        >
          <ReviewIcon size={24} />
          <p className="m-0 grow text-[15px]">
            <strong>{plural(review.count, 'paiement')} à valider</strong> dans {review.tontineName}
          </p>
          <Link
            href={`/tontines/${review.tontineId}/valider` as Route}
            className="btn min-h-11 bg-wait-deep px-4 text-sm text-white! hover:bg-ink"
          >
            Valider
          </Link>
        </div>
      ))}

      {dues.length > 0 && (
        <section aria-labelledby="a-payer" className="flex flex-col gap-3">
          <h2 id="a-payer" className="title text-lg">
            À payer
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {dues.map((due) => {
              const badge = contributionBadge(due.displayStatus);
              const days = daysUntil(due.dueDate);
              const late = due.displayStatus === 'LATE';
              const declared = due.displayStatus === 'DECLARED';
              return (
                <article
                  key={due.contributionId}
                  className={`card ${late ? 'border-late-line' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col">
                      <strong>{due.tontineName}</strong>
                      <span className="label">
                        Tour {due.roundNumber} · échéance {formatDateFr(due.dueDate)}
                      </span>
                    </div>
                    <Pill tone={badge.tone}>{badge.label}</Pill>
                  </div>
                  <p className="big-amount">{formatFcfa(due.amountDue)}</p>
                  {!declared && (
                    <p
                      className={`m-0 text-sm font-semibold ${
                        late ? 'text-late' : days <= 3 ? 'text-wait' : 'text-muted'
                      }`}
                    >
                      {dueIn(due.dueDate)}
                    </p>
                  )}
                  {declared ? (
                    <p className="label">
                      Déclaré. En attente de confirmation par l’organisateur·rice.
                    </p>
                  ) : (
                    <Link
                      href={`/tontines/${due.tontineId}/tours/${due.roundId}/payer` as Route}
                      className="btn btn-primary"
                    >
                      J’ai payé
                    </Link>
                  )}
                </article>
              );
            })}
          </div>
          {later.map((group) => (
            <Link
              key={group.tontineId}
              href={`/tontines/${group.tontineId}/tours` as Route}
              className="tap-link gap-1 self-start text-sm font-semibold"
            >
              {group.count > 1
                ? `Voir les ${String(group.count)} tours suivants`
                : 'Voir le tour suivant'}
              {later.length > 1 && <span className="font-normal"> · {group.tontineName}</span>}
              <ChevronIcon size={18} />
            </Link>
          ))}
        </section>
      )}

      <section aria-labelledby="mes-tontines" className="flex flex-col gap-3">
        <h2 id="mes-tontines" className="title text-lg">
          Mes tontines
        </h2>
        {tontines.length === 0 ? (
          <EmptyState
            title="Aucune tontine pour l’instant"
            action={
              <Link href="/tontines/nouvelle" className="btn btn-primary mt-2">
                <PlusIcon size={20} />
                Créer une tontine
              </Link>
            }
          >
            Créez votre tontine, ou ouvrez le lien d’invitation reçu sur WhatsApp.
          </EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {tontines.map((tontine) => {
              const badge = tontineBadge(tontine.status);
              return (
                <Link
                  key={tontine.id}
                  href={`/tontines/${tontine.id}` as Route}
                  className="card text-ink! no-underline transition-colors hover:border-brand-line"
                >
                  <div className="flex items-start justify-between gap-2">
                    <strong className="text-[17px]">{tontine.name}</strong>
                    <Pill tone={badge.tone}>{badge.label}</Pill>
                  </div>
                  <span className="amount text-lg">
                    {formatFcfa(tontine.contributionAmount)}{' '}
                    <span className="font-normal text-muted">
                      · {frequencyLabelFr(tontine.frequency).toLocaleLowerCase('fr')}
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="label">
                      {plural(tontine.memberCount, 'membre')}
                      {tontine.myMembership.role === 'ORGANIZER' && (
                        <>
                          {' · '}
                          <span className="font-semibold text-brand">{roleLabelsFr.ORGANIZER}</span>
                        </>
                      )}
                    </span>
                    <ChevronIcon size={20} className="text-muted" />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
        {tontines.length > 0 && (
          <Link href="/tontines/nouvelle" className="btn btn-secondary">
            <PlusIcon size={20} />
            Créer une tontine
          </Link>
        )}
      </section>
    </>
  );
}
