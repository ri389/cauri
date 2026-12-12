import { formatInstantFr } from '@cauri/contracts';
import type { Route } from 'next';
import Link from 'next/link';
import { AlertIcon, ShieldIcon } from '@/components/icons';
import { Notice } from '@/components/ui';
import { getAuditPage, getMembers, verifyAudit } from '@/lib/data';
import { describeEvent, type JournalTone } from '@/lib/journal';

export const metadata = { title: 'Journal' };

const DOTS: Readonly<Record<JournalTone, string>> = {
  ok: 'bg-ok-bright',
  wait: 'bg-wait-bright',
  late: 'bg-late-dot',
  brand: 'bg-brand',
};

export default async function JournalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { apres } = await searchParams;
  const cursor = typeof apres === 'string' ? apres : undefined;
  const [page, verification, members] = await Promise.all([
    getAuditPage(id, cursor),
    verifyAudit(id),
    getMembers(id),
  ]);
  const names = new Map(members.map((m) => [m.membershipId, m.displayName]));

  return (
    <div className="flex flex-col gap-4">
      {verification.valid ? (
        <Notice tone="ok" title="Journal intègre ✓" icon={<ShieldIcon size={22} />}>
          Les {verification.eventCount} événements sont chaînés : aucun n’a été modifié ni supprimé.
          Vérifié le {formatInstantFr(verification.verifiedAt)}.
        </Notice>
      ) : (
        <Notice tone="late" title="Le journal a été altéré" icon={<AlertIcon size={22} />}>
          La chaîne est rompue à l’événement n°{verification.brokenAtSeq}. Prévenez les autres
          membres.
        </Notice>
      )}

      <section aria-label="Événements" className="card">
        <ol className="m-0 flex list-none flex-col p-0">
          {page.items.map((event) => {
            const line = describeEvent(event, names);
            return (
              <li key={line.seq} className="flex gap-3 border-b border-line py-3 last:border-0">
                <span
                  className={`mt-1.5 size-2.5 flex-none rounded-full ${DOTS[line.tone]}`}
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5">
                  <p className="m-0 text-[15px]">
                    {line.sentence.map((run, index) =>
                      run.strong ? (
                        <strong key={index}>{run.text}</strong>
                      ) : (
                        <span key={index}>{run.text}</span>
                      ),
                    )}
                  </p>
                  <span className="label">
                    {formatInstantFr(line.occurredAt)} · n°{line.seq}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        {page.items.length === 0 && <p className="label">Aucun événement.</p>}
      </section>
      <div className="flex gap-2">
        {cursor && (
          <Link href={`/tontines/${id}/journal` as Route} className="btn btn-neutral">
            Plus récents
          </Link>
        )}
        {page.nextCursor && (
          <Link
            href={`/tontines/${id}/journal?apres=${encodeURIComponent(page.nextCursor)}` as Route}
            className="btn btn-secondary"
          >
            Événements plus anciens
          </Link>
        )}
      </div>
    </div>
  );
}
