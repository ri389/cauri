'use client';

import { OfflineIcon } from '@/components/icons';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="card items-center px-5 py-8 text-center">
      <OfflineIcon size={48} className="text-muted" />
      <strong className="text-lg">Connexion impossible</strong>
      <p className="label text-sm">
        Vérifiez votre connexion internet puis réessayez. Vos données sont en sécurité.
      </p>
      <button
        type="button"
        className="btn btn-primary mt-2"
        onClick={() => {
          reset();
        }}
      >
        Réessayer
      </button>
    </div>
  );
}
