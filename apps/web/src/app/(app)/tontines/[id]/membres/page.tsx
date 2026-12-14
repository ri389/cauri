import { formatFcfa, formatPhone, roleLabelsFr } from '@cauri/contracts';
import { Avatar, Pill } from '@/components/ui';
import { avatarPath } from '@/lib/paths';
import { getMembers, getTontine } from '@/lib/data';

export const metadata = { title: 'Membres' };

export default async function MembersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [tontine, members] = await Promise.all([getTontine(id), getMembers(id)]);
  const ordered = [...members].sort(
    (a, b) =>
      (a.payoutPosition ?? Number.MAX_SAFE_INTEGER) - (b.payoutPosition ?? Number.MAX_SAFE_INTEGER),
  );

  return (
    <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
      {ordered.map((member) => {
        const me = member.membershipId === tontine.myMembership.membershipId;
        const standing = member.standing;
        return (
          <li key={member.membershipId} className="card flex-row! items-center gap-3">
            <Avatar
              name={member.displayName}
              me={me}
              size={44}
              src={avatarPath(member.userId, member.avatarUpdatedAt)}
            />
            <div className="flex min-w-0 grow flex-col gap-0.5">
              <strong className="truncate">
                {member.displayName}
                {me && <span className="font-normal text-muted"> (vous)</span>}
              </strong>
              {member.phone !== null && (
                <span className="label tabular-nums">{formatPhone(member.phone)}</span>
              )}
              <span className="label">
                {member.payoutPosition !== null && `Passe au tour ${member.payoutPosition}`}
                {standing?.hasReceivedPayout && ' · a reçu le pot ✓'}
                {member.role === 'ORGANIZER' && (
                  <span className="font-semibold text-brand">
                    {member.payoutPosition !== null && ' · '}
                    {roleLabelsFr.ORGANIZER}
                  </span>
                )}
              </span>
            </div>
            {standing &&
              (standing.upToDate ? (
                <Pill tone="ok">À jour</Pill>
              ) : (
                <span className="flex flex-col items-end gap-1">
                  <Pill tone="late">En retard</Pill>
                  <span className="text-[13px] font-semibold text-late">
                    {formatFcfa(standing.lateAmount)}
                  </span>
                </span>
              ))}
          </li>
        );
      })}
    </ul>
  );
}
