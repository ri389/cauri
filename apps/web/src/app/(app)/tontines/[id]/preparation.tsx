import type { Member, Tontine } from '@cauri/contracts';
import { formatDateFr, formatFcfa, formatPhone, frequencyPhraseFr } from '@cauri/contracts';
import type { Route } from 'next';
import Link from 'next/link';
import {
  cancelTontine,
  createInvitation,
  leaveTontine,
  lockMembers,
  removeMember,
  revokeInvitation,
  setPayoutOrder,
  startTontine,
  unlockMembers,
} from '@/app/actions/tontines';
import { CopyButton, SubmitButton } from '@/components/client';
import { ActionForm, PayoutOrderEditor } from '@/components/forms';
import { CheckIcon, DiceIcon, WhatsAppIcon } from '@/components/icons';
import { Avatar, Notice } from '@/components/ui';
import { getCurrentInvitation, getDraw, getMembers } from '@/lib/data';
import { avatarPath } from '@/lib/paths';
import { env } from '@/lib/env';
import { plural } from '@/lib/format';

const MIN_MEMBERS = 2;

function MemberRows({
  members,
  tontine,
  canRemove,
}: {
  members: readonly Member[];
  tontine: Tontine;
  canRemove: boolean;
}) {
  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
      {members.map((member) => {
        const me = member.membershipId === tontine.myMembership.membershipId;
        return (
          <li key={member.membershipId} className="flex items-center gap-3 py-2.5">
            <Avatar
              name={member.displayName}
              me={me}
              size={36}
              src={avatarPath(member.userId, member.avatarUpdatedAt)}
            />
            <span className="flex min-w-0 grow flex-col">
              <span className="flex min-w-0 items-baseline gap-1">
                <span className="truncate font-medium">{member.displayName}</span>
                {me && <span className="flex-none text-muted">(vous)</span>}
              </span>
              {member.phone !== null && (
                <span className="label tabular-nums">{formatPhone(member.phone)}</span>
              )}
              {/* A small line rather than a wide pill: the name keeps its room. */}
              {member.role === 'ORGANIZER' && (
                <span className="text-[13px] font-semibold text-brand">Organisateur·rice</span>
              )}
            </span>
            {member.role !== 'ORGANIZER' && canRemove && (
              <ActionForm
                action={removeMember.bind(null, tontine.id, member.membershipId)}
                confirm={`Retirer ${member.displayName} de la tontine ? Cette personne ne fera plus partie des membres.`}
                className="flex"
              >
                <SubmitButton className="btn btn-danger min-h-11 px-3 text-sm" pendingLabel="…">
                  Retirer
                </SubmitButton>
              </ActionForm>
            )}
          </li>
        );
      })}
    </ul>
  );
}

async function InvitationCard({ tontine }: { tontine: Tontine }) {
  const invitation = await getCurrentInvitation(tontine.id);
  if (!invitation) {
    return (
      <section className="card">
        <h2 className="title text-lg">Inviter les membres</h2>
        <p className="label text-sm">Aucun lien actif. Créez-en un pour l’envoyer sur WhatsApp.</p>
        <ActionForm action={createInvitation.bind(null, tontine.id)}>
          <SubmitButton>Créer un lien d’invitation</SubmitButton>
        </ActionForm>
      </section>
    );
  }
  const url = `${env().PUBLIC_URL}/rejoindre/${invitation.code}`;
  const message = `Rejoins ma tontine « ${tontine.name} » sur Cauri (${formatFcfa(tontine.contributionAmount)} par tour, ${frequencyPhraseFr(tontine.frequency)}, premier tour le ${formatDateFr(tontine.startDate)}) :\n${url}`;
  return (
    <section className="card">
      <h2 className="title text-lg">Inviter les membres</h2>
      <p className="label text-sm">
        Envoyez ce lien. Chaque personne crée son compte avec son numéro et rejoint la tontine.
      </p>
      <p className="m-0 rounded-xl border border-dashed border-field bg-canvas px-3.5 py-3 text-sm break-all">
        {url}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn bg-[#075E54] text-white! hover:bg-[#054A42]"
        >
          <WhatsAppIcon size={20} />
          WhatsApp
        </a>
        <CopyButton text={url} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <ActionForm
          action={createInvitation.bind(null, tontine.id)}
          confirm="Créer un nouveau lien ? L’ancien ne fonctionnera plus."
          className="flex flex-col"
        >
          <SubmitButton className="btn btn-neutral min-h-11 px-3 text-sm" pendingLabel="Création…">
            Nouveau lien
          </SubmitButton>
        </ActionForm>
        <ActionForm
          action={revokeInvitation.bind(null, tontine.id)}
          confirm="Désactiver le lien ? Plus personne ne pourra rejoindre avec, jusqu’à ce que vous en créiez un nouveau."
          className="flex flex-col"
        >
          <SubmitButton className="btn btn-danger min-h-11 px-3 text-sm" pendingLabel="…">
            Désactiver le lien
          </SubmitButton>
        </ActionForm>
      </div>
    </section>
  );
}

async function OrderCard({ tontine, members }: { tontine: Tontine; members: readonly Member[] }) {
  if (tontine.payoutOrderMode === 'RANDOM_DRAW') {
    const draw = await getDraw(tontine.id);
    return (
      <section className="card">
        <div className="flex items-center gap-2">
          <DiceIcon size={22} className="text-brand" />
          <h2 className="title text-lg">Tirage au sort</h2>
        </div>
        {draw ? (
          <>
            <p className="label text-sm">
              Le tirage est engagé : son empreinte est publiée maintenant, avant le résultat. Au
              démarrage, la graine est révélée et chacun peut vérifier que l’ordre n’a pas été
              choisi.
            </p>
            <p className="m-0 rounded-xl bg-canvas px-3.5 py-3 font-mono text-xs break-all">
              {draw.seedCommitment}
            </p>
            <Link
              href={`/tontines/${tontine.id}/tirage` as Route}
              className="tap-link -my-2 self-start text-sm font-semibold"
            >
              Comment ça marche ?
            </Link>
          </>
        ) : (
          <p className="label text-sm">
            Le tirage sera engagé quand la liste des membres sera validée.
          </p>
        )}
      </section>
    );
  }
  const ordered = [...members].sort(
    (a, b) =>
      (a.payoutPosition ?? Number.MAX_SAFE_INTEGER) - (b.payoutPosition ?? Number.MAX_SAFE_INTEGER),
  );
  return (
    <section className="card">
      <h2 className="title text-lg">Ordre de passage</h2>
      <p className="label text-sm">
        Le premier de la liste reçoit le pot du tour 1, et ainsi de suite.
      </p>
      <PayoutOrderEditor
        action={setPayoutOrder.bind(null, tontine.id)}
        members={ordered.map(({ membershipId, displayName }) => ({ membershipId, displayName }))}
      />
    </section>
  );
}

export async function Preparation({ tontine }: { tontine: Tontine }) {
  const members = await getMembers(tontine.id);
  const organizer = tontine.myMembership.role === 'ORGANIZER';
  const draft = tontine.status === 'DRAFT';
  const locked = tontine.status === 'MEMBERS_LOCKED';
  const enough = members.length >= MIN_MEMBERS;
  // A manual order must be saved before starting; a draw is made by the server.
  const orderReady =
    tontine.payoutOrderMode === 'RANDOM_DRAW' || members.every((m) => m.payoutPosition !== null);
  const startHint = !locked
    ? 'Validez d’abord la liste des membres.'
    : orderReady
      ? null
      : 'Enregistrez d’abord l’ordre de passage.';

  if (tontine.status === 'CANCELLED') {
    return (
      <Notice tone="late" title="Cette tontine a été annulée">
        Elle n’a jamais démarré : aucun paiement n’a été enregistré.
      </Notice>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-4">
        {!organizer && (
          <Notice tone="wait" title="La tontine n’a pas encore démarré">
            {tontine.organizer.displayName} la démarrera quand tout le monde aura rejoint. Premier
            tour prévu le {formatDateFr(tontine.startDate)}.
          </Notice>
        )}
        {organizer && draft && <InvitationCard tontine={tontine} />}

        <section className="card">
          <div className="flex items-center justify-between gap-2">
            <h2 className="title text-lg">Membres</h2>
            <span className="label">{plural(members.length, 'membre')}</span>
          </div>
          <MemberRows members={members} tontine={tontine} canRemove={organizer && draft} />
          {organizer && draft && (
            <ActionForm action={lockMembers.bind(null, tontine.id)}>
              <SubmitButton className="btn btn-secondary" disabled={!enough}>
                <CheckIcon size={20} />
                Valider la liste des membres
              </SubmitButton>
              {!enough && (
                <p className="label text-center">Il faut au moins {MIN_MEMBERS} membres.</p>
              )}
            </ActionForm>
          )}
          {organizer && locked && (
            <ActionForm action={unlockMembers.bind(null, tontine.id)}>
              <SubmitButton className="btn btn-neutral">Rouvrir la liste</SubmitButton>
            </ActionForm>
          )}
          {!organizer && draft && (
            <ActionForm
              action={leaveTontine.bind(null, tontine.id)}
              confirm="Quitter cette tontine ? Vous ne ferez plus partie de ses membres."
            >
              <SubmitButton className="btn btn-danger">Quitter la tontine</SubmitButton>
            </ActionForm>
          )}
        </section>
      </div>

      {organizer && (
        <div className="flex flex-col gap-4">
          {locked && <OrderCard tontine={tontine} members={members} />}

          <section className="card">
            <h2 className="title text-lg">Démarrer</h2>
            <p className="label text-sm">
              Premier tour le {formatDateFr(tontine.startDate)} · pot de{' '}
              {formatFcfa(tontine.potAmount)} par tour.
            </p>
            <ActionForm
              action={startTontine.bind(null, tontine.id)}
              confirm="Démarrer la tontine ? Les membres et l’ordre de passage seront définitifs."
            >
              <SubmitButton disabled={startHint !== null} pendingLabel="Démarrage…">
                Démarrer la tontine
              </SubmitButton>
              {startHint && <p className="label text-center">{startHint}</p>}
            </ActionForm>
          </section>

          <ActionForm
            action={cancelTontine.bind(null, tontine.id)}
            confirm="Annuler définitivement cette tontine ? Elle ne pourra plus démarrer. Cette action est définitive."
          >
            <SubmitButton className="btn btn-danger">Annuler la tontine</SubmitButton>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
