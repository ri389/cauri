import { formatPhone } from '@cauri/contracts';
import { changePassword, logout, updateProfile } from '@/app/actions/auth';
import { SubmitButton } from '@/components/client';
import { ChangePasswordButton, EditableField } from '@/components/forms';
import { LogoutIcon } from '@/components/icons';
import { Avatar } from '@/components/ui';
import { getMe } from '@/lib/data';
import { splitName } from '@/lib/format';

export const metadata = { title: 'Profil' };

export default async function ProfilePage() {
  const me = await getMe();
  const { firstName, lastName } = splitName(me.displayName);

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={me.displayName} me size={64} />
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
          <div className="flex flex-col py-3">
            <span className="label">Téléphone</span>
            <span className="text-[17px] font-medium tabular-nums">{formatPhone(me.phone)}</span>
            <span className="label">Votre numéro sert à vous connecter.</span>
          </div>
        </div>
      </section>

      <section aria-labelledby="securite" className="card">
        <h2 id="securite" className="title text-lg">
          Sécurité
        </h2>
        <ChangePasswordButton action={changePassword} />
      </section>

      <form action={logout}>
        <SubmitButton className="btn btn-danger w-full" pendingLabel="Déconnexion…">
          <LogoutIcon size={20} />
          Se déconnecter
        </SubmitButton>
      </form>
    </div>
  );
}
