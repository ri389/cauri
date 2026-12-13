import { formatPhone } from '@cauri/contracts';
import {
  changePassword,
  changePhone,
  logout,
  removeAvatar,
  updateProfile,
  uploadAvatar,
} from '@/app/actions/auth';
import { SubmitButton } from '@/components/client';
import { AvatarEditor, ChangePasswordButton, EditableField, PhoneField } from '@/components/forms';
import { LogoutIcon } from '@/components/icons';
import { getMe } from '@/lib/data';
import { splitName } from '@/lib/format';
import { avatarPath } from '@/lib/paths';

export const metadata = { title: 'Profil' };

export default async function ProfilePage() {
  const me = await getMe();
  const { firstName, lastName } = splitName(me.displayName);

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
            label="Prénom"
            name="firstName"
            value={firstName}
            hidden={{ lastName }}
            action={updateProfile}
            autoComplete="given-name"
          />
          <EditableField
            label="Nom"
            name="lastName"
            value={lastName}
            hidden={{ firstName }}
            action={updateProfile}
            autoComplete="family-name"
          />
          <PhoneField phone={formatPhone(me.phone)} action={changePhone} />
        </div>
      </section>

      <section aria-labelledby="securite" className="card">
        <h2 id="securite" className="title text-lg">
          Sécurité
        </h2>
        <ChangePasswordButton action={changePassword} />
      </section>

      <form action={logout}>
        <SubmitButton
          className="btn btn-danger w-full max-lg:bg-late-soft"
          pendingLabel="Déconnexion…"
        >
          <LogoutIcon size={20} />
          Se déconnecter
        </SubmitButton>
      </form>
    </div>
  );
}
