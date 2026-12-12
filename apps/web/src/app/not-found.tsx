import Link from 'next/link';
import { CauriMark } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col items-center justify-center gap-3 px-5 text-center">
      <CauriMark size={56} muted />
      <h1 className="title">Page introuvable</h1>
      <p className="label text-[15px]">
        Cette page n’existe pas, ou vous n’êtes pas membre de cette tontine.
      </p>
      <Link href="/" className="btn btn-primary mt-2">
        Retour à l’accueil
      </Link>
    </main>
  );
}
