import { formatInstantFr } from '@cauri/contracts';
import { notFound } from 'next/navigation';
import { DrawVerifier } from '@/components/draw-verifier';
import { ChevronIcon, DiceIcon } from '@/components/icons';
import { Notice } from '@/components/ui';
import { getDraw, getTontine } from '@/lib/data';

export const metadata = { title: 'Tirage au sort' };

/** A value of the draw (hash, seed), for those who want to check by hand. */
function TechnicalValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <code className="rounded-xl bg-canvas px-3.5 py-3 text-xs break-all">{value}</code>
    </div>
  );
}

export default async function DrawPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tontine = await getTontine(id);
  if (tontine.payoutOrderMode !== 'RANDOM_DRAW') notFound();
  const draw = await getDraw(id);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
      {draw === null ? (
        <Notice tone="wait" title="Pas encore de tirage">
          Il sera engagé quand l’organisateur·rice validera la liste des membres.
        </Notice>
      ) : (
        <section className="card gap-3">
          <h2 className="title text-lg">Ordre de passage</h2>
          {draw.seed !== null && draw.resultOrder !== null ? (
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
          ) : (
            <p className="label text-sm">
              Le tirage est engagé : l’ordre sera connu au démarrage de la tontine. D’ici là,
              personne ne le connaît, pas même l’organisateur·rice.
            </p>
          )}
        </section>
      )}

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
        {draw !== null && (
          // The raw values matter to the curious, not to every member: folded.
          <details className="group rounded-xl border border-line">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3.5 text-sm font-semibold text-brand [&::-webkit-details-marker]:hidden">
              Détails techniques
              <ChevronIcon size={18} className="transition-transform group-open:rotate-90" />
            </summary>
            <div className="flex flex-col gap-3 px-3.5 pb-3.5">
              <TechnicalValue
                label={`Empreinte publiée le ${formatInstantFr(draw.committedAt)}`}
                value={draw.seedCommitment}
              />
              {draw.seed !== null && (
                <TechnicalValue
                  label={`Graine révélée${draw.revealedAt ? ` le ${formatInstantFr(draw.revealedAt)}` : ''}`}
                  value={draw.seed}
                />
              )}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
