import { formatPhone } from '@cauri/contracts';
import { changePassword, logout, updateProfile } from '@/app/actions/auth';
import { SubmitButton } from '@/components/client';
import { PasswordForm, ProfileNameForm } from '@/components/forms';
import { LogoutIcon } from '@/components/icons';
import { Avatar } from '@/components/ui';
import { getMe } from '@/lib/data';

export const metadata = { title: 'Profil' };

export default async function ProfilePage() {
  const me = await getMe();
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar name={me.displayName} me size={64} />
        <div className="flex flex-col">
          <h1 className="title text-2xl">{me.displayName}</h1>
          <span className="label text-[15px] tabular-nums">{formatPhone(me.phone)}</span>
        </div>
      </div>
      <ProfileNameForm action={updateProfile} name={me.displayName} />
      <PasswordForm action={changePassword} />
      <form action={logout}>
        <SubmitButton className="btn btn-danger w-full" pendingLabel="Déconnexion…">
          <LogoutIcon size={20} />
          Se déconnecter
        </SubmitButton>
      </form>
    </div>
  );
}
