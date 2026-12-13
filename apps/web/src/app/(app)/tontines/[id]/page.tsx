import { formatFcfa } from '@cauri/contracts';
import type { Route } from 'next';
import Link from 'next/link';
import { CheckIcon, ReviewIcon } from '@/components/icons';
import { CurrentRoundCard } from '@/components/round';
import { Notice, ProgressBar, Stat } from '@/components/ui';
import { getMemberAvatars, getTontine, getTontineDashboard } from '@/lib/data';
import { plural } from '@/lib/format';
import { Preparation } from './preparation';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: (await getTontine(id)).name };
}

export default async function TontinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tontine = await getTontine(id);
  if (tontine.startedAt === null) return <Preparation tontine={tontine} />;

  const [dashboard, avatars] = await Promise.all([getTontineDashboard(id), getMemberAvatars(id)]);
  const { currentRound: round, totals, myStanding: standing } = dashboard;
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  const myMembershipId = tontine.myMembership.membershipId;
  const mine = round?.contributions.find((c) => c.membershipId === myMembershipId);
  const canDeclare = mine && (mine.displayStatus === 'PENDING' || mine.displayStatus === 'LATE');

  return (
    <>
      {tontine.status === 'COMPLETED' && (
        <Notice tone="ok" title="Tontine terminée" icon={<CheckIcon size={22} />}>
          Les {totals.roundsTotal} tours ont été versés. Merci à tous les membres !
        </Notice>
      )}
      {tontine.status === 'CANCELLED' && <Notice tone="late" title="Cette tontine a été annulée" />}

      {organizer && dashboard.pendingReviewCount > 0 && (
        <div className="flex items-center gap-3 rounded-2xl border border-wait-line bg-wait-soft px-4 py-3 text-wait-deep">
          <ReviewIcon size={24} />
          <p className="m-0 grow text-[15px]">
            <strong>{plural(dashboard.pendingReviewCount, 'paiement')} à valider</strong>
          </p>
          <Link
            href={`/tontines/${id}/valider` as Route}
            className="btn min-h-10 bg-wait-deep px-4 text-sm text-white! hover:bg-ink"
          >
            Valider
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        {round ? (
          <CurrentRoundCard
            round={round}
            roundsTotal={totals.roundsTotal}
            tontineId={id}
            myMembershipId={myMembershipId}
            organizer={organizer}
            avatars={avatars}
          />
        ) : (
          <section className="card">
            <h2 className="title text-lg">Pot par tour</h2>
            <p className="big-amount">{formatFcfa(tontine.potAmount)}</p>
          </section>
        )}

        <div className="flex flex-col gap-4">
          {standing && (
            <section aria-labelledby="ma-situation" className="card gap-4">
              <h2 id="ma-situation" className="title text-lg">
                Ma situation
              </h2>
              <div className="grid grid-cols-2 gap-4">
                <Stat
                  label="Mon tour"
                  value={standing.payoutRoundNumber ? `Tour ${standing.payoutRoundNumber}` : '—'}
                  hint={standing.hasReceivedPayout ? 'Pot reçu ✓' : 'Pas encore reçu'}
                />
                <Stat
                  label="Déjà versé"
                  value={formatFcfa(standing.confirmedAmount)}
                  hint={plural(standing.confirmedCount, 'tour')}
                />
                <Stat
                  label="Statut"
                  value={standing.upToDate ? 'À jour' : 'En retard'}
                  tone={standing.upToDate ? 'ok' : 'late'}
                  hint={
                    standing.declaredCount > 0
                      ? `${plural(standing.declaredCount, 'paiement')} en attente`
                      : undefined
                  }
                />
                {standing.lateAmount > 0 && (
                  <Stat label="À régulariser" value={formatFcfa(standing.lateAmount)} tone="late" />
                )}
              </div>
              {canDeclare && round && (
                <Link
                  href={`/tontines/${id}/tours/${round.id}/payer` as Route}
                  className="btn btn-primary"
                >
                  J’ai payé le tour {round.number}
                </Link>
              )}
              {mine?.displayStatus === 'DECLARED' && (
                <p className="label">
                  Votre paiement du tour {round?.number} attend la confirmation.
                </p>
              )}
            </section>
          )}

          <section aria-labelledby="totaux" className="card gap-3">
            <h2 id="totaux" className="title text-lg">
              Totaux
            </h2>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm">
                <strong className="amount">{formatFcfa(totals.collected)}</strong>{' '}
                <span className="text-muted">
                  collectés sur {formatFcfa(totals.expected)} attendus
                </span>
              </span>
              <ProgressBar
                confirmed={totals.collected}
                total={totals.expected}
                label="Montant collecté"
                thin
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm">
                <strong className="amount">
                  {totals.roundsPaidOut} / {totals.roundsTotal}
                </strong>{' '}
                <span className="text-muted">tours versés</span>
              </span>
              <ProgressBar
                confirmed={totals.roundsPaidOut}
                total={totals.roundsTotal}
                label="Tours versés"
                thin
                color="bg-brand"
              />
            </div>
            {totals.lateContributionCount > 0 && (
              <p className="m-0 text-sm font-semibold text-late">
                {plural(totals.lateContributionCount, 'paiement')} en retard ·{' '}
                {formatFcfa(totals.lateAmount)}
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
