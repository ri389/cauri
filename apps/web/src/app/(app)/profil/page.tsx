import { formatPhone } from '@cauri/contracts';
import Link from 'next/link';
import {
  changePassword,
  changePhone,
  confirmEmail,
  deleteAccount,
  logout,
  removeAvatar,
  requestEmailChange,
  updateProfile,
  uploadAvatar,
} from '@/app/actions/auth';
import { SubmitButton } from '@/components/client';
import {
  AvatarEditor,
  ChangePasswordButton,
  DeleteAccountButton,
  EditableField,
  EmailField,
  PhoneField,
} from '@/components/forms';
import { ChevronIcon, InfoIcon, LogoutIcon } from '@/components/icons';
import { getMe } from '@/lib/data';
import { avatarPath } from '@/lib/paths';

export const metadata = { title: 'Profil' };

export default async function ProfilePage() {
  const me = await getMe();

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-center gap-4">
        <AvatarEditor
          name={me.displayName}
          src={avatarPath(me.id, me.avatarUpdatedAt)}
          uploadAction={uploadAvatar}
          removeAction={removeAvatar}
        />
        <h1 className="title text-2xl">{me.displayName}</h1>
      </div>

      <section aria-labelledby="infos" className="card gap-0">
        <h2 id="infos" className="title text-lg">
          Mes informations
        </h2>
        <div className="flex flex-col divide-y divide-line">
          <EditableField
            label="Nom"
            name="lastName"
            value={me.lastName}
            action={updateProfile}
            autoComplete="family-name"
          />
          <EditableField
            label="Prénom(s)"
            name="firstName"
            value={me.firstName}
            action={updateProfile}
            autoComplete="given-name"
          />
          <PhoneField phone={formatPhone(me.phone)} action={changePhone} />
          <EmailField
            email={me.email}
            requestAction={requestEmailChange}
            confirmAction={confirmEmail}
          />
        </div>
      </section>

      <section aria-labelledby="securite" className="card">
        <h2 id="securite" className="title text-lg">
          Sécurité
        </h2>
        <ChangePasswordButton action={changePassword} />
      </section>

      <Link
        href="/a-propos"
        className="card flex-row items-center gap-3 text-ink! no-underline hover:border-brand-line hover:bg-brand-soft"
      >
        <span className="flex size-10 flex-none items-center justify-center rounded-full bg-brand-soft text-brand">
          <InfoIcon size={22} />
        </span>
        <span className="flex min-w-0 grow flex-col">
          <span className="font-semibold">À propos de Cauri</span>
          <span className="label">Questions fréquentes, confidentialité, conditions</span>
        </span>
        <ChevronIcon size={20} className="flex-none text-muted" />
      </Link>

      <form action={logout}>
        <SubmitButton
          className="btn btn-danger w-full max-lg:bg-late-soft"
          pendingLabel="Déconnexion…"
        >
          <LogoutIcon size={20} />
          Se déconnecter
        </SubmitButton>
      </form>

      <section aria-labelledby="suppression" className="card mt-4">
        <h2 id="suppression" className="title text-lg">
          Supprimer mon compte
        </h2>
        <p className="m-0 text-ink-soft">
          Vos informations personnelles sont effacées. Vous ne pourrez plus vous connecter.
        </p>
        <DeleteAccountButton action={deleteAccount} />
      </section>
    </div>
  );
}
