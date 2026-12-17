import { formatDateFr } from '@cauri/contracts';
import type { Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronIcon } from '@/components/icons';
import { RoundBadge, RoundCounts, RoundProgress } from '@/components/round';
import { Avatar } from '@/components/ui';
import { getMemberAvatars, getRounds, getTontine } from '@/lib/data';

export const metadata = { title: 'Tours' };

export default async function RoundsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tontine = await getTontine(id);
  if (tontine.startedAt === null) notFound();
  const [rounds, avatars] = await Promise.all([getRounds(id), getMemberAvatars(id)]);

  return (
    <ol className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
      {rounds.map((round) => (
        <li key={round.id}>
          <Link
            href={`/tontines/${id}/tours/${round.id}` as Route}
            className="card h-full text-ink! no-underline transition-colors hover:border-brand-line"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col">
                <strong className="text-[17px]">Tour {round.number}</strong>
                <span className="label">{formatDateFr(round.dueDate)}</span>
              </div>
              <span className="flex items-center gap-1">
                <RoundBadge round={round} />
                {/* The whole card opens the round: the arrow says so, at the top. */}
                <ChevronIcon size={20} className="-mr-1 text-muted" />
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Avatar
                name={round.beneficiary.displayName}
                me={round.beneficiary.membershipId === tontine.myMembership.membershipId}
                size={32}
                src={avatars.get(round.beneficiary.membershipId)}
              />
              <span className="min-w-0 truncate text-[15px]">
                <span className="text-muted">Pour </span>
                {round.beneficiary.membershipId === tontine.myMembership.membershipId
                  ? 'vous'
                  : round.beneficiary.displayName}
              </span>
            </div>
            <RoundProgress round={round} />
            <RoundCounts counts={round.counts} />
          </Link>
        </li>
      ))}
    </ol>
  );
}
