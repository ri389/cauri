import { formatFcfa, frequencyLabelsFr } from '@cauri/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BackIcon } from '@/components/icons';
import { TontineTabs } from '@/components/nav';
import { Pill } from '@/components/ui';
import { getPendingDeclarations, getTontine } from '@/lib/data';
import { plural, tontineBadge } from '@/lib/format';

export default async function TontineLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tontine = await getTontine(id);
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  const started = tontine.startedAt !== null;
  const pending = organizer && tontine.status === 'ACTIVE' ? await getPendingDeclarations(id) : [];
  const badge = tontineBadge(tontine.status);
  const base = `/tontines/${id}`;

  const tabs = [
    { href: base, label: started ? 'Tableau de bord' : 'Préparation' },
    ...(started ? [{ href: `${base}/tours`, label: 'Tours' }] : []),
    { href: `${base}/membres`, label: 'Membres' },
    ...(tontine.payoutOrderMode === 'RANDOM_DRAW'
      ? [{ href: `${base}/tirage`, label: 'Tirage' }]
      : []),
    { href: `${base}/journal`, label: 'Journal' },
    ...(organizer && tontine.status === 'ACTIVE'
      ? [{ href: `${base}/valider`, label: 'Paiements à valider', badge: pending.length }]
      : []),
  ];

  return (
    <>
      <header className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <Link
            href="/"
            aria-label="Retour à l’accueil"
            className="btn btn-neutral min-h-11 px-2.5 lg:hidden"
          >
            <BackIcon size={22} />
          </Link>
          <div className="flex min-w-0 grow flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="title text-2xl">{tontine.name}</h1>
              <Pill tone={badge.tone}>{badge.label}</Pill>
            </div>
            <p className="label text-sm">
              {formatFcfa(tontine.contributionAmount)} ·{' '}
              {frequencyLabelsFr[tontine.frequency].toLocaleLowerCase('fr')} ·{' '}
              {plural(tontine.memberCount, 'membre')} · organisée par{' '}
              {organizer ? 'vous' : tontine.organizer.displayName}
            </p>
          </div>
        </div>
        <TontineTabs tabs={tabs} />
      </header>
      {children}
    </>
  );
}
