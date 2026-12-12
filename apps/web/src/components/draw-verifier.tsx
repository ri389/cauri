'use client';

import { verifyDraw, type DrawRecord, type DrawVerification } from '@cauri/domain';
import { useState } from 'react';
import { AlertIcon, CheckIcon, ShieldIcon } from './icons';

const CHECK_LABELS: Readonly<Record<keyof DrawVerification['checks'], string>> = {
  algorithmSupported: 'Méthode de tirage connue',
  participantsHashMatches: 'La liste des participants est celle de l’engagement',
  seedMatchesCommitment: 'La graine correspond à l’empreinte publiée',
  resultOrderMatches: 'L’ordre de passage découle bien de la graine',
};

/** Shows the drawn order and recomputes the draw in the browser. */
export function DrawVerifier({ record }: { record: DrawRecord }) {
  const [result, setResult] = useState<DrawVerification | null>(null);
  const names = new Map(record.participants.map((p) => [p.membershipId, p.displayName]));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="label">Ordre tiré</span>
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {record.resultOrder.map((membershipId, index) => (
            <li
              key={membershipId}
              className="flex items-center gap-3 rounded-[10px] bg-canvas px-3 py-2"
            >
              <span className="amount w-14 text-sm text-muted">Tour {index + 1}</span>
              <span>{names.get(membershipId) ?? 'Membre'}</span>
            </li>
          ))}
        </ol>
      </div>
      {result === null ? (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setResult(verifyDraw(record));
          }}
        >
          <ShieldIcon size={20} />
          Vérifier le tirage
        </button>
      ) : (
        <div
          role="status"
          className={`flex flex-col gap-2 rounded-xl px-3.5 py-3 ${
            result.valid ? 'bg-ok-soft text-ok' : 'bg-late-soft text-late-deep'
          }`}
        >
          <strong className="flex items-center gap-2">
            {result.valid ? <CheckIcon size={20} /> : <AlertIcon size={20} />}
            {result.valid ? 'Tirage vérifié ✓' : 'Le tirage ne correspond pas'}
          </strong>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {Object.entries(CHECK_LABELS).map(([key, label]) => (
              <li key={key}>
                {result.checks[key as keyof DrawVerification['checks']] ? '✓' : '✗'} {label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
