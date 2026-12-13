import { formatInstantFr } from '@cauri/contracts';
import { notFound } from 'next/navigation';
import { DrawVerifier } from '@/components/draw-verifier';
import { DiceIcon } from '@/components/icons';
import { Notice } from '@/components/ui';
import { getDraw, getTontine } from '@/lib/data';

export const metadata = { title: 'Tirage au sort' };

export default async function DrawPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tontine = await getTontine(id);
  if (tontine.payoutOrderMode !== 'RANDOM_DRAW') notFound();
  const draw = await getDraw(id);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
      <section className="card gap-3">
        <div className="flex items-center gap-2">
          <DiceIcon size={22} className="text-brand" />
          <h2 className="title text-lg">Un tirage que chacun peut vérifier</h2>
        </div>
        <ol className="m-0 flex flex-col gap-2 pl-5 text-[15px]">
          <li>
            À la validation des membres, Cauri tire une graine secrète et publie son{' '}
            <strong>empreinte</strong> (engagement).
          </li>
          <li>Au démarrage, la graine est révélée : l’ordre de passage en découle.</li>
          <li>
            Votre navigateur refait le calcul : si l’empreinte et l’ordre correspondent, personne
            n’a pu choisir le résultat.
          </li>
        </ol>
      </section>

      {draw === null ? (
        <Notice tone="wait" title="Pas encore de tirage">
          Il sera engagé quand l’organisateur·rice validera la liste des membres.
        </Notice>
      ) : (
        <section className="card gap-3">
          <div className="flex flex-col gap-1">
            <span className="label">Engagement publié le {formatInstantFr(draw.committedAt)}</span>
            <code className="rounded-xl bg-canvas px-3.5 py-3 text-xs break-all">
              {draw.seedCommitment}
            </code>
          </div>
          {draw.seed === null || draw.resultOrder === null ? (
            <p className="label text-sm">
              La graine sera révélée au démarrage de la tontine. L’ordre n’est connu de personne
              d’ici là.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <span className="label">
                  Graine révélée
                  {draw.revealedAt ? ` le ${formatInstantFr(draw.revealedAt)}` : ''}
                </span>
                <code className="rounded-xl bg-canvas px-3.5 py-3 text-xs break-all">
                  {draw.seed}
                </code>
              </div>
              <DrawVerifier
                record={{
                  algorithm: draw.algorithm,
                  participants: draw.participants,
                  participantsHash: draw.participantsHash,
                  seedCommitment: draw.seedCommitment,
                  seed: draw.seed,
                  resultOrder: draw.resultOrder,
                }}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}
