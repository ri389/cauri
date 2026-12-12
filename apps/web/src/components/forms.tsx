'use client';

import { PAYMENT_METHODS } from '@cauri/domain';
import { paymentMethodLabelsFr } from '@cauri/contracts';
import { useActionState, useState, type ReactNode } from 'react';
import type { ActionState, FormAction } from '@/lib/action-state';
import { DaysRange, SubmitButton } from './client';
import { ArrowDownIcon, ArrowUpIcon } from './icons';
import { FieldError, FormError } from './ui';

const INITIAL: ActionState = {};

/** A form posting to a server action, with its error shown above the content. */
export function ActionForm({
  action,
  children,
  className = 'flex flex-col gap-3',
  confirm,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  /** Asks before submitting, for actions that cannot be undone. */
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL);
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      <FormError message={state.error} />
      {children}
    </form>
  );
}

function TextField({
  label,
  name,
  error,
  hint,
  ...input
}: {
  label: ReactNode;
  name: string;
  error?: string | undefined;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      {label}
      <input
        name={name}
        className={`input ${error ? 'border-late!' : ''}`}
        aria-invalid={error ? true : undefined}
        {...input}
      />
      {hint && !error && <span className="label font-normal">{hint}</span>}
      <FieldError message={error} />
    </label>
  );
}

export function AuthForm({
  mode,
  action,
  next,
}: {
  mode: 'login' | 'register';
  action: FormAction;
  next: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL);
  const fields = state.fields ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error} />
      <input type="hidden" name="suivant" value={next} />
      {mode === 'register' && (
        <TextField
          label="Nom affiché"
          name="displayName"
          autoComplete="name"
          placeholder="Ex. : Rachidatou Sanni"
          hint="C’est le nom que verront les autres membres."
          error={fields.displayName}
          required
        />
      )}
      <TextField
        label="Numéro de téléphone"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="01 97 00 00 01"
        error={fields.phone}
        required
      />
      <TextField
        label="Mot de passe"
        name="password"
        type="password"
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        hint={mode === 'register' ? '8 caractères minimum.' : undefined}
        error={fields.password}
        required
      />
      <SubmitButton pendingLabel={mode === 'login' ? 'Connexion…' : 'Création du compte…'}>
        {mode === 'login' ? 'Se connecter' : 'Créer mon compte'}
      </SubmitButton>
    </form>
  );
}

const MIN_AMOUNT = 500;

/** "50000" → "50 000" while typing. */
function groupDigits(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function CreateTontineForm({ action, today }: { action: FormAction; today: string }) {
  const [state, formAction] = useActionState(action, INITIAL);
  const fields = state.fields ?? {};
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'MONTHLY'>('MONTHLY');
  const [mode, setMode] = useState<'MANUAL' | 'RANDOM_DRAW'>('RANDOM_DRAW');
  const value = Number(amount.replace(/\D/g, '')) || 0;

  return (
    <form action={formAction} className="flex flex-col gap-[18px]" noValidate>
      <FormError message={state.error} />
      <TextField
        label="Nom de la tontine"
        name="name"
        placeholder="Ex. : Famille Sanni"
        error={fields.name}
        maxLength={60}
        required
      />
      <label className="field">
        Montant par tour
        <span className="flex">
          <input
            name="contributionAmount"
            inputMode="numeric"
            className={`input rounded-r-none! text-lg font-bold ${fields.contributionAmount ? 'border-late!' : ''}`}
            value={amount}
            onChange={(event) => {
              setAmount(groupDigits(event.target.value));
            }}
            placeholder="10 000"
            aria-describedby="amount-hint"
            required
          />
          <span className="flex h-[50px] items-center rounded-r-xl border-[1.5px] border-l-0 border-field bg-track px-3.5 font-semibold">
            FCFA
          </span>
        </span>
        <span id="amount-hint" className="label font-normal">
          Entre 500 et 5 000 000 FCFA
        </span>
        <FieldError message={fields.contributionAmount} />
      </label>

      <fieldset className="field m-0 border-0 p-0">
        <legend className="mb-1.5">Fréquence</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['WEEKLY', 'Hebdomadaire'],
              ['MONTHLY', 'Mensuelle'],
            ] as const
          ).map(([option, label]) => (
            <label
              key={option}
              className={`btn text-[15px] ${frequency === option ? 'bg-brand text-white' : 'btn-secondary'}`}
            >
              <input
                type="radio"
                name="frequency"
                value={option}
                checked={frequency === option}
                onChange={() => {
                  setFrequency(option);
                }}
                className="accent-white"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <TextField
        label="Date de début"
        name="startDate"
        type="date"
        min={today}
        defaultValue=""
        error={fields.startDate}
        hint="Échéance du premier tour."
        required
      />

      <fieldset className="field m-0 border-0 p-0">
        <legend className="mb-1.5">Ordre de passage</legend>
        <div className="flex flex-col gap-2">
          {(
            [
              ['MANUAL', 'Manuel', 'Vous choisissez l’ordre des membres.'],
              ['RANDOM_DRAW', 'Tirage au sort', 'Un tirage que chaque membre peut vérifier.'],
            ] as const
          ).map(([option, title, description]) => (
            <label
              key={option}
              className={`card cursor-pointer flex-row! gap-3 p-3.5 font-normal ${mode === option ? 'border-2 border-brand' : ''}`}
            >
              <input
                type="radio"
                name="payoutOrderMode"
                value={option}
                checked={mode === option}
                onChange={() => {
                  setMode(option);
                }}
                className="size-5 accent-brand"
              />
              <span className="flex flex-col">
                <strong>{title}</strong>
                <span className="label text-sm">{description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="gracePeriodDays">Délai de grâce</label>
        <DaysRange name="gracePeriodDays" defaultValue={0} />
        <span className="label font-normal">
          Temps accordé après l’échéance avant « En retard » (0 à 14 jours).
        </span>
      </div>

      <div className="card border-brand-line bg-brand-soft">
        <p className="label font-semibold text-brand">Pot par tour</p>
        <p className="big-amount text-brand">
          {value >= MIN_AMOUNT ? `${groupDigits(String(value))} FCFA × membres` : '—'}
        </p>
        <p className="label text-brand">
          Chaque membre verse le montant à chaque tour ; le pot s’ajuste à chaque nouveau membre.
        </p>
      </div>

      <SubmitButton pendingLabel="Création…">Créer la tontine</SubmitButton>
    </form>
  );
}

export function PaymentMethodField({ defaultMethod = 'MTN_MOMO' }: { defaultMethod?: string }) {
  const [method, setMethod] = useState(defaultMethod);
  return (
    <fieldset className="field m-0 border-0 p-0">
      <legend className="mb-2">Moyen de paiement</legend>
      <div className="flex flex-col gap-2">
        {PAYMENT_METHODS.map((option) => (
          <label
            key={option}
            className={`flex min-h-[50px] cursor-pointer items-center gap-3 rounded-xl px-3.5 ${
              method === option
                ? 'border-2 border-brand bg-brand-soft font-semibold'
                : 'border-[1.5px] border-field font-medium'
            }`}
          >
            <input
              type="radio"
              name="method"
              value={option}
              checked={method === option}
              onChange={() => {
                setMethod(option);
              }}
              className="size-5 accent-brand"
            />
            {paymentMethodLabelsFr[option]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Declaring a payment, or recording the payout: method + optional reference. */
export function PaymentForm({
  action,
  idempotencyKey,
  submitLabel,
  hint,
}: {
  action: FormAction;
  idempotencyKey: string;
  submitLabel: string;
  hint?: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL);
  const fields = state.fields ?? {};
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <FormError message={state.error} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <PaymentMethodField />
      <TextField
        label={
          <span>
            Référence de la transaction <span className="label font-normal">(facultatif)</span>
          </span>
        }
        name="reference"
        placeholder="Ex. : MP250104.1022.A07"
        maxLength={64}
        error={fields.reference}
      />
      {hint && <p className="label text-sm">{hint}</p>}
      <SubmitButton pendingLabel="Envoi…">{submitLabel}</SubmitButton>
    </form>
  );
}

/** Confirm, or open the reason box and reject. */
export function ReviewButtons({
  confirmAction,
  rejectAction,
}: {
  confirmAction: FormAction;
  rejectAction: FormAction;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [confirmState, confirm] = useActionState(confirmAction, INITIAL);
  const [rejectState, reject] = useActionState(rejectAction, INITIAL);

  if (rejecting) {
    return (
      <form action={reject} className="flex flex-col gap-2.5 rounded-xl bg-late-soft p-3">
        <FormError message={rejectState.error} />
        <label className="field text-late-deep">
          Motif du rejet (obligatoire)
          <textarea
            name="reason"
            className="input h-[76px] resize-none py-2.5"
            minLength={3}
            maxLength={280}
            required
            placeholder="Ex. : je n’ai pas reçu le transfert."
          />
          <FieldError message={rejectState.fields?.reason} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn btn-neutral"
            onClick={() => {
              setRejecting(false);
            }}
          >
            Annuler
          </button>
          <SubmitButton className="btn btn-danger-solid" pendingLabel="Rejet…">
            Rejeter
          </SubmitButton>
        </div>
      </form>
    );
  }
  return (
    <form action={confirm} className="flex flex-col gap-2">
      <FormError message={confirmState.error} />
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            setRejecting(true);
          }}
        >
          Rejeter
        </button>
        <SubmitButton className="btn btn-success" pendingLabel="Confirmation…">
          Confirmer
        </SubmitButton>
      </div>
    </form>
  );
}

/** Reorders members with up/down buttons (works with keyboard and screen readers). */
export function PayoutOrderEditor({
  action,
  members,
}: {
  action: FormAction;
  members: readonly { membershipId: string; displayName: string }[];
}) {
  const [order, setOrder] = useState(members);
  const move = (index: number, delta: number) => {
    setOrder((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (item) next.splice(index + delta, 0, item);
      return next;
    });
  };
  return (
    <ActionForm action={action}>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {order.map((member, index) => (
          <li
            key={member.membershipId}
            className="flex items-center gap-3 rounded-[10px] bg-canvas px-3 py-2"
          >
            <input type="hidden" name="membershipId" value={member.membershipId} />
            <span className="amount w-6 text-center">{index + 1}</span>
            <span className="grow">{member.displayName}</span>
            <button
              type="button"
              className="btn min-h-11 px-2.5 btn-neutral"
              disabled={index === 0}
              onClick={() => {
                move(index, -1);
              }}
              aria-label={`Monter ${member.displayName}`}
            >
              <ArrowUpIcon size={18} />
            </button>
            <button
              type="button"
              className="btn min-h-11 px-2.5 btn-neutral"
              disabled={index === order.length - 1}
              onClick={() => {
                move(index, 1);
              }}
              aria-label={`Descendre ${member.displayName}`}
            >
              <ArrowDownIcon size={18} />
            </button>
          </li>
        ))}
      </ol>
      <SubmitButton className="btn btn-secondary" pendingLabel="Enregistrement…">
        Enregistrer cet ordre
      </SubmitButton>
    </ActionForm>
  );
}

export function ProfileNameForm({ action, name }: { action: FormAction; name: string }) {
  const [state, formAction] = useActionState(action, INITIAL);
  return (
    <form action={formAction} className="card">
      <FormError message={state.error} />
      <TextField
        label="Nom affiché"
        name="displayName"
        defaultValue={name}
        error={state.fields?.displayName}
        required
      />
      <SubmitButton className="btn btn-secondary">Enregistrer</SubmitButton>
    </form>
  );
}

export function PasswordForm({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState(action, INITIAL);
  const fields = state.fields ?? {};
  return (
    <form action={formAction} className="card">
      <strong>Changer le mot de passe</strong>
      <FormError message={state.error} />
      <TextField
        label="Mot de passe actuel"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        error={fields.currentPassword}
        required
      />
      <TextField
        label="Nouveau mot de passe"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        hint="8 caractères minimum. Vos autres appareils seront déconnectés."
        error={fields.newPassword}
        required
      />
      <SubmitButton className="btn btn-secondary">Changer le mot de passe</SubmitButton>
    </form>
  );
}
