import Link from 'next/link';
import { createTontine } from '@/app/actions/tontines';
import { CreateTontineForm } from '@/components/forms';
import { BackIcon } from '@/components/icons';
import { todayInBenin } from '@/lib/format';

export const metadata = { title: 'Créer une tontine' };

export default function NewTontinePage() {
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-5">
      <div className="flex items-center gap-2">
        <Link href="/" aria-label="Retour à l’accueil" className="btn btn-neutral min-h-11 px-2.5">
          <BackIcon size={22} />
        </Link>
        <h1 className="title text-2xl">Créer une tontine</h1>
      </div>
      <p className="label text-[15px]">
        Vous pourrez inviter les membres juste après. Rien n’est définitif avant le démarrage.
      </p>
      <CreateTontineForm action={createTontine} today={todayInBenin()} />
    </div>
  );
}
