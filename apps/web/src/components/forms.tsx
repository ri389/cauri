'use client';

import {
  FREQUENCY_UNITS,
  MAX_FREQUENCY_INTERVAL,
  MAX_GRACE_PERIOD_DAYS,
  PAYMENT_METHODS,
  shortestPeriodDays,
  type Frequency,
  type FrequencyUnit,
} from '@cauri/domain';
import {
  frequencyUnitLabelFr,
  PASSWORD_RULES,
  paymentMethodLabelsFr,
  RESET_CODE_LENGTH,
} from '@cauri/contracts';
import Link from 'next/link';
import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ActionState, FormAction } from '@/lib/action-state';
import { DaysRange, PendingContext, SubmitButton } from './client';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CameraIcon,
  CheckIcon,
  CloseIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
  PencilIcon,
  TrashIcon,
} from './icons';
import { DatePicker } from './date-picker';
import { PinInput } from './pin-input';
import { Select } from './select';
import { Avatar, FieldError, FormError } from './ui';

const INITIAL: ActionState = {};

/**
 * Binds a form to a server action. With JavaScript the submission goes
 * through `onSubmit`, which keeps what the user typed when the action answers
 * with an error (React resets a form posted through its `action` prop). The
 * `action` prop stays for browsers that have not loaded the script yet.
 */
function useActionForm(action: FormAction, confirm?: string) {
  const [state, formAction, pending] = useActionState(action, INITIAL);
  // A submission waiting for the person to confirm it in the site's dialog.
  const [asking, setAsking] = useState<{ data: FormData; label: string; danger: boolean } | null>(
    null,
  );
  const send = (data: FormData) => {
    startTransition(() => {
      formAction(data);
    });
  };
  const onSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { submitter } = event.nativeEvent;
    const data = new FormData(event.currentTarget, submitter);
    if (confirm === undefined) {
      send(data);
      return;
    }
    // The dialog's button repeats the action's own words ("Retirer", "Démarrer la tontine").
    const words = submitter?.textContent.trim() ?? '';
    setAsking({
      data,
      label: words === '' ? 'Confirmer' : words,
      danger: submitter?.classList.contains('btn-danger') ?? false,
    });
  };
  const confirmation =
    confirm === undefined
      ? undefined
      : {
          message: confirm,
          asking,
          accept: () => {
            if (asking) send(asking.data);
            setAsking(null);
          },
          dismiss: () => {
            setAsking(null);
          },
        };
  return { state, pending, confirmation, props: { action: formAction, onSubmit } };
}

/**
 * Asks before an action that cannot be undone, in the site's style (not the
 * browser's alert). The message is "Question ? Details.": the question is the
 * title, the rest explains.
 */
function ConfirmPopup({
  confirmation,
}: {
  confirmation: NonNullable<ReturnType<typeof useActionForm>['confirmation']>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { message, asking, accept, dismiss } = confirmation;
  const cut = message.indexOf('?');
  const title = cut < 0 ? message : message.slice(0, cut + 1);
  const details = cut < 0 ? '' : message.slice(cut + 1).trim();
  const danger = asking?.danger ?? false;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (asking && !element.open) element.showModal();
    if (!asking && element.open) element.close();
  }, [asking]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={dismiss}
      className="mx-auto mt-auto mb-0 w-full max-w-none rounded-t-2xl border-0 bg-white p-0 text-ink shadow-xl backdrop:bg-ink/50 sm:m-auto sm:max-w-[420px] sm:rounded-2xl"
    >
      {asking && (
        <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start gap-3">
            <span
              className={`flex size-11 flex-none items-center justify-center rounded-full ${danger ? 'bg-late-soft text-late' : 'bg-brand-soft text-brand'}`}
            >
              <AlertIcon size={22} />
            </span>
            <div className="flex flex-col gap-1 pt-1.5">
              <h2 id={titleId} className="title text-lg">
                {title}
              </h2>
              {details !== '' && <p className="m-0 text-ink-soft">{details}</p>}
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary sm:min-w-28" onClick={dismiss}>
              Retour
            </button>
            <button
              type="button"
              className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'} sm:min-w-28`}
              onClick={accept}
              autoFocus
            >
              {asking.label}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** The label a person sees for a field, found from its name in the form. */
function fieldLabel(form: HTMLFormElement, name: string): string | undefined {
  const element = form.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`);
  if (!element) return undefined;
  // Radio groups and custom fields (Select, DatePicker) are named by their wrapper.
  const legend = element.closest('fieldset')?.querySelector('legend');
  if (legend) return legend.textContent.trim();
  const own = element.parentElement?.querySelector('[id$="-label"]');
  if (own) return own.textContent.trim();
  const label = element instanceof HTMLInputElement ? element.labels?.[0] : undefined;
  // A label may wrap the input and its hint: its first text is the name.
  const text = label?.childNodes[0]?.textContent?.trim();
  return text === '' ? undefined : text;
}

/** Where to bring the person back to: the field itself, or its visible control. */
function focusTarget(form: HTMLFormElement, name: string): HTMLElement | null {
  const element = form.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`);
  if (element instanceof HTMLInputElement && element.type === 'hidden') {
    return element.parentElement?.querySelector<HTMLElement>('button') ?? null;
  }
  return element;
}

/**
 * After a failed submission, a dialog lists what to fix: on a long form the
 * messages under the fields may be out of sight. "Corriger" brings the
 * person back to the first field in error.
 */
function ErrorPopup({
  state,
  formRef,
}: {
  state: ActionState;
  formRef: React.RefObject<HTMLFormElement | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [items, setItems] = useState<{ name: string; label?: string; message: string }[]>([]);

  useEffect(() => {
    const form = formRef.current;
    if (!state.error || !form) return;
    setItems(
      Object.entries(state.fields ?? {}).flatMap(([name, message]) =>
        message === undefined ? [] : [{ name, label: fieldLabel(form, name), message }],
      ),
    );
    dialog.current?.showModal();
  }, [state, formRef]);

  const fix = () => {
    dialog.current?.close();
    const form = formRef.current;
    const first = items[0];
    if (!form || !first) return;
    const target = focusTarget(form, first.name);
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="mx-auto mt-auto mb-0 w-full max-w-none rounded-t-2xl border-0 bg-white p-0 text-ink shadow-xl backdrop:bg-ink/50 sm:m-auto sm:max-w-[420px] sm:rounded-2xl"
    >
      <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <span className="flex size-11 flex-none items-center justify-center rounded-full bg-late-soft text-late">
            <AlertIcon size={22} />
          </span>
          <h2 id={titleId} className="title text-lg">
            {items.length > 0 ? 'Quelques informations à corriger' : 'Ça n’a pas marché'}
          </h2>
        </div>
        {items.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {items.map((item) => (
              <li key={item.name} className="flex gap-2.5 rounded-xl bg-late-soft px-3.5 py-3">
                <CloseIcon size={18} className="mt-0.5 flex-none text-late" />
                <span className="flex flex-col text-sm">
                  {item.label !== undefined && (
                    <strong className="text-late-deep">{item.label}</strong>
                  )}
                  <span className="text-ink-soft">{item.message}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-ink-soft">{state.error}</p>
        )}
        <button type="button" className="btn btn-primary" onClick={fix} autoFocus>
          {items.length > 0 ? 'Corriger' : 'Compris'}
        </button>
      </div>
    </dialog>
  );
}

function Form({
  form,
  className,
  noValidate,
  errorPopup = true,
  children,
}: {
  form: ReturnType<typeof useActionForm>;
  className?: string;
  noValidate?: boolean;
  /** Off inside dialogs, where the field messages are always in sight. */
  errorPopup?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} {...form.props} className={className} noValidate={noValidate}>
      <PendingContext value={form.pending}>{children}</PendingContext>
      {errorPopup && <ErrorPopup state={form.state} formRef={ref} />}
      {form.confirmation && <ConfirmPopup confirmation={form.confirmation} />}
    </form>
  );
}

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
  const form = useActionForm(action, confirm);
  return (
    <Form form={form} className={className}>
      <FormError message={form.state.error} />
      {children}
    </Form>
  );
}

function TextField({
  label,
  name,
  error,
  hint,
  after,
  className: extraClass = '',
  ...input
}: {
  label: ReactNode;
  name: string;
  error?: string | undefined;
  hint?: string | undefined;
  /** Shown right under the input (e.g. a live checklist). */
  after?: ReactNode;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const note = error ?? hint;
  const secret = input.type === 'password';
  const [visible, setVisible] = useState(false);
  const field = (
    <input
      id={id}
      name={name}
      className={`input ${extraClass} ${error ? 'border-late!' : ''} ${secret ? 'pr-14' : ''}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={note ? `${id}-note` : undefined}
      {...input}
      type={secret && visible ? 'text' : input.type}
      {...(secret ? { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } : {})}
    />
  );
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {secret ? (
        <div className="relative">
          {field}
          <button
            type="button"
            className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-r-xl border-0 bg-transparent text-muted hover:text-ink"
            aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            aria-pressed={visible}
            aria-controls={id}
            onClick={() => {
              setVisible((value) => !value);
            }}
          >
            {visible ? <EyeOffIcon size={22} /> : <EyeIcon size={22} />}
          </button>
        </div>
      ) : (
        field
      )}
      {after}
      {error ? (
        <span id={`${id}-note`} className="text-[13px] font-medium text-late">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-note`} className="label font-normal">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

/** Conditions under a field: met ones turn green, the others stay red. */
function Checklist({ items }: { items: readonly { label: string; met: boolean }[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
      {items.map((item) => (
        <li
          key={item.label}
          className={`flex items-center gap-1.5 font-medium ${item.met ? 'text-ok' : 'text-late'}`}
        >
          {item.met ? <CheckIcon size={16} /> : <CloseIcon size={16} />}
          {item.label}
          <span className="sr-only">{item.met ? ' : respecté' : ' : non respecté'}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A new password and its confirmation, each with its conditions checked as
 * the user types. The rules are the API's (`PASSWORD_RULES`).
 */
function NewPasswordFields({
  name,
  label,
  confirmLabel,
  fields,
  autoFocus = false,
}: {
  name: string;
  label: string;
  confirmLabel: string;
  fields: Partial<Record<string, string>>;
  autoFocus?: boolean;
}) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  return (
    <>
      <TextField
        label={label}
        name={name}
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
        }}
        error={fields[name]}
        autoFocus={autoFocus}
        required
        after={
          // Shown from the first character: an empty field is not an error yet.
          password !== '' && (
            <Checklist
              items={PASSWORD_RULES.map((rule) => ({
                label: rule.labelFr,
                met: rule.test(password),
              }))}
            />
          )
        }
      />
      <TextField
        label={confirmLabel}
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        value={confirmation}
        onChange={(event) => {
          setConfirmation(event.target.value);
        }}
        // Once typed, the live message below already says whether it matches.
        error={confirmation === '' ? fields.confirmPassword : undefined}
        required
        after={
          confirmation !== '' && (
            <Checklist
              items={[
                confirmation === password
                  ? { label: 'Les mots de passe correspondent', met: true }
                  : { label: 'Les mots de passe ne correspondent pas', met: false },
              ]}
            />
          )
        }
      />
    </>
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
  return mode === 'login' ? (
    <LoginForm action={action} next={next} />
  ) : (
    <RegisterForm action={action} next={next} />
  );
}

/** Sign-in with the phone number or the email address: Cauri tells which. */
function LoginForm({ action, next }: { action: FormAction; next: string }) {
  const form = useActionForm(action);
  const { state } = form;
  const fields = state.fields ?? {};
  return (
    <Form form={form} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error} />
      <input type="hidden" name="suivant" value={next} />
      <TextField
        label="Numéro ou adresse e-mail"
        name="identifier"
        type="text"
        inputMode="email"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder="Ex. : 01 97 00 00 01"
        error={fields.identifier}
        required
      />
      <div className="flex flex-col gap-1.5">
        <TextField
          label="Mot de passe"
          name="password"
          type="password"
          autoComplete="current-password"
          error={fields.password}
          required
        />
        <Link
          href="/mot-de-passe-oublie"
          className="inline-flex min-h-11 items-center self-end text-sm font-semibold"
        >
          Mot de passe oublié ?
        </Link>
      </div>
      <SubmitButton pendingLabel="Connexion…">Se connecter</SubmitButton>
    </Form>
  );
}

/**
 * Sign-up in two steps, in one form: the details (with the email address),
 * then the code sent to that address. The details stay in the form, hidden,
 * so the second step sends everything again with the code.
 */
function RegisterForm({ action, next }: { action: FormAction; next: string }) {
  const form = useActionForm(action);
  const { state } = form;
  const fields = state.fields ?? {};
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [email, setEmail] = useState('');

  // Each new answer of the action moves between the steps (set during render,
  // as React recommends for state that follows another value).
  const [answered, setAnswered] = useState(state);
  if (answered !== state) {
    setAnswered(state);
    // The code went out: ask for it. An error about the details: show them again.
    if (state.ok) setStep('code');
    else if (Object.keys(state.fields ?? {}).some((field) => field !== 'code')) setStep('details');
  }

  return (
    <Form form={form} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error} />
      <input type="hidden" name="suivant" value={next} />
      <div className={step === 'details' ? 'flex flex-col gap-4' : 'hidden'}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Nom"
            name="lastName"
            autoComplete="family-name"
            placeholder="Ex. : Sanni"
            error={fields.lastName}
            required
          />
          <TextField
            label="Prénom(s)"
            name="firstName"
            autoComplete="given-name"
            placeholder="Ex. : Rachidatou Ayélé"
            error={fields.firstName}
            required
          />
        </div>
        <TextField
          label="Numéro de téléphone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="01 97 00 00 01"
          hint="Les membres de vos tontines vous paient sur ce numéro."
          error={fields.phone}
          required
        />
        <TextField
          label="Adresse e-mail"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="awa@exemple.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          hint="Nous y enverrons un code pour la confirmer."
          error={fields.email}
          required
        />
        <NewPasswordFields
          name="password"
          label="Mot de passe"
          confirmLabel="Confirmer le mot de passe"
          fields={fields}
        />
        <SubmitButton name="step" value="code" pendingLabel="Envoi du code…">
          Continuer
        </SubmitButton>
      </div>
      {step === 'code' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-xl border border-solid border-brand-line bg-brand-soft px-4 py-3.5">
            <span className="flex size-10 flex-none items-center justify-center rounded-full bg-white text-brand">
              <MailIcon size={20} />
            </span>
            <p className="m-0 text-[15px] text-ink-soft">
              Un code vient d’être envoyé à{' '}
              <strong className="text-ink [overflow-wrap:anywhere]">
                {email.trim().toLowerCase()}
              </strong>
              . Pensez à regarder dans les courriers indésirables.
            </p>
          </div>
          <PinInput
            label="Code reçu par e-mail"
            name="code"
            length={RESET_CODE_LENGTH}
            hint="Il expire au bout de 15 minutes."
            error={fields.code}
            autoFocus
          />
          <SubmitButton name="step" value="create" pendingLabel="Création du compte…">
            Créer mon compte
          </SubmitButton>
          <button
            type="button"
            className="btn min-h-11 bg-transparent px-3 text-[15px] text-brand hover:bg-brand-soft"
            onClick={() => {
              setStep('details');
            }}
          >
            Modifier mes informations ou renvoyer un code
          </button>
        </div>
      )}
    </Form>
  );
}

/** Forgotten password, step 1: the phone number that will receive a code. */
export function ResetRequestForm({ action }: { action: FormAction }) {
  const form = useActionForm(action);
  const { state } = form;
  return (
    <Form form={form} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error} />
      <TextField
        label="Numéro de téléphone"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="01 97 00 00 01"
        hint="Celui avec lequel vous vous connectez."
        error={state.fields?.phone}
        autoFocus
        required
      />
      <SubmitButton pendingLabel="Envoi du code…">Recevoir un code par e-mail</SubmitButton>
      <p className="label m-0 text-center">
        Le code part à l’adresse e-mail confirmée dans votre profil. Sans adresse, le mot de passe
        ne peut pas encore être récupéré.
      </p>
    </Form>
  );
}

/** The 6-digit code received by email, in large spaced digits. */
function CodeField({ error }: { error: string | undefined }) {
  return (
    <PinInput
      label="Code reçu par e-mail"
      name="code"
      length={RESET_CODE_LENGTH}
      hint="Il expire au bout de 15 minutes."
      error={error}
      autoFocus
    />
  );
}

/** Forgotten password, step 2: the code received by email and the new password. */
export function ResetPasswordForm({ action, phone }: { action: FormAction; phone: string }) {
  const form = useActionForm(action);
  const { state } = form;
  const fields = state.fields ?? {};
  return (
    <Form form={form} className="flex flex-col gap-4" noValidate>
      <FormError message={state.error} />
      <input type="hidden" name="phone" value={phone} />
      <CodeField error={fields.code} />
      <NewPasswordFields
        name="newPassword"
        label="Nouveau mot de passe"
        confirmLabel="Confirmer le nouveau mot de passe"
        fields={fields}
      />
      <SubmitButton pendingLabel="Changement…">Changer le mot de passe</SubmitButton>
    </Form>
  );
}

const MIN_AMOUNT = 500;

/** "50000" → "50 000" while typing. */
function groupDigits(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const FREQUENCY_CHOICES = [
  ['DAY', 'Quotidienne'],
  ['WEEK', 'Hebdomadaire'],
  ['MONTH', 'Mensuelle'],
  ['CUSTOM', 'Personnalisée'],
] as const;
type FrequencyChoice = (typeof FREQUENCY_CHOICES)[number][0];

/** The usual frequencies in one tap, or "every N days / weeks / months". */
function FrequencyField({
  error,
  onChange,
}: {
  error?: string | undefined;
  onChange: (frequency: Frequency) => void;
}) {
  const [choice, setChoice] = useState<FrequencyChoice>('MONTH');
  const [interval, setIntervalText] = useState('2');
  const [unit, setUnit] = useState<FrequencyUnit>('WEEK');
  const count = Number(interval) || 0;
  const intervalId = useId();

  const update = (next: { choice?: FrequencyChoice; interval?: string; unit?: FrequencyUnit }) => {
    const c = next.choice ?? choice;
    const i = next.interval ?? interval;
    const u = next.unit ?? unit;
    if (next.choice) setChoice(next.choice);
    if (next.interval !== undefined) setIntervalText(next.interval);
    if (next.unit) setUnit(next.unit);
    onChange(c === 'CUSTOM' ? { unit: u, interval: Number(i) || 0 } : { unit: c, interval: 1 });
  };

  return (
    <fieldset className="field m-0 border-0 p-0">
      <legend className="mb-1.5">Fréquence</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {FREQUENCY_CHOICES.map(([option, label]) => (
          <label
            key={option}
            className={`btn px-2 text-[15px] ${choice === option ? 'bg-brand text-white' : 'btn-secondary'}`}
          >
            <input
              type="radio"
              name="frequencyChoice"
              value={option}
              checked={choice === option}
              onChange={() => {
                update({ choice: option });
              }}
              className="accent-white"
            />
            {label}
          </label>
        ))}
      </div>
      {choice === 'CUSTOM' && (
        <div className="mt-3 flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor={intervalId} className="font-semibold">
              Tous les
            </label>
            <input
              id={intervalId}
              name="frequencyInterval"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_FREQUENCY_INTERVAL[unit]}
              value={interval}
              onChange={(event) => {
                update({ interval: event.target.value });
              }}
              className={`input w-20 text-center ${error ? 'border-late!' : ''}`}
              aria-describedby={`${intervalId}-hint`}
              required
            />
            <Select
              name="frequencyUnit"
              ariaLabel="Unité"
              value={unit}
              onChange={(next) => {
                update({ unit: next as FrequencyUnit });
              }}
              options={FREQUENCY_UNITS.map((option) => ({
                value: option,
                label: frequencyUnitLabelFr(option, count),
              }))}
              className="flex-1"
            />
          </div>
          <span id={`${intervalId}-hint`} className="label font-normal">
            De 1 à 31 jours, 12 semaines ou 12 mois. Ex. : tous les 10 jours.
          </span>
        </div>
      )}
      <FieldError message={error} />
    </fieldset>
  );
}

export function CreateTontineForm({ action, today }: { action: FormAction; today: string }) {
  const form = useActionForm(action);
  const { state } = form;
  const fields = state.fields ?? {};
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<Frequency>({ unit: 'MONTH', interval: 1 });
  // A contribution must be late before the next round is due.
  const graceMax = Math.max(0, Math.min(MAX_GRACE_PERIOD_DAYS, shortestPeriodDays(frequency) - 1));
  const [mode, setMode] = useState<'MANUAL' | 'RANDOM_DRAW'>('RANDOM_DRAW');
  const value = Number(amount.replace(/\D/g, '')) || 0;

  return (
    <Form form={form} className="flex flex-col gap-[18px]" noValidate>
      <FormError message={state.error} />
      <TextField
        label="Nom de la tontine"
        name="name"
        placeholder="Ex. : Famille Sanni"
        error={fields.name}
        maxLength={80}
        required
      />
      <label className="field">
        Montant par tour
        <span className="flex">
          <input
            name="contributionAmount"
            inputMode="numeric"
            // Typed digits are bold; the example stays light, so it is not taken for a value.
            className={`input rounded-r-none! text-lg font-bold placeholder:text-base placeholder:font-normal ${fields.contributionAmount ? 'border-late!' : ''}`}
            value={amount}
            onChange={(event) => {
              setAmount(groupDigits(event.target.value));
            }}
            placeholder="Ex. : 10 000"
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

      <FrequencyField error={fields.frequency} onChange={setFrequency} />

      <DatePicker
        label="Date de début"
        name="startDate"
        today={today}
        min={today}
        error={fields.startDate}
        hint="Échéance du premier tour."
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
        {graceMax > 0 ? (
          <>
            <DaysRange name="gracePeriodDays" defaultValue={0} max={graceMax} />
            <span className="label font-normal">
              Temps accordé après l’échéance avant « En retard » (0 à {graceMax}{' '}
              {graceMax > 1 ? 'jours' : 'jour'}, moins qu’un tour).
            </span>
          </>
        ) : (
          <>
            <input type="hidden" name="gracePeriodDays" value="0" />
            <span id="gracePeriodDays" className="label font-normal">
              Aucun délai possible : un tour revient chaque jour.
            </span>
          </>
        )}
        <FieldError message={fields.gracePeriodDays} />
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
    </Form>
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
  const form = useActionForm(action);
  const { state } = form;
  const fields = state.fields ?? {};
  return (
    <Form form={form} className="flex flex-col gap-4">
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
    </Form>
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
  const confirmForm = useActionForm(confirmAction);
  const rejectForm = useActionForm(rejectAction);
  const confirmState = confirmForm.state;
  const rejectState = rejectForm.state;

  if (rejecting) {
    return (
      <Form form={rejectForm} className="flex flex-col gap-2.5 rounded-xl bg-late-soft p-3">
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
      </Form>
    );
  }
  return (
    <Form form={confirmForm} className="flex flex-col gap-2">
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
    </Form>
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

/** A modal dialog: a bottom sheet on phones, centered on larger screens. */
function Dialog({
  dialogRef,
  title,
  children,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  title: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="mx-auto mt-auto mb-0 w-full max-w-none rounded-t-2xl border-0 bg-white p-0 text-ink shadow-xl backdrop:bg-ink/50 sm:m-auto sm:max-w-[440px] sm:rounded-2xl"
    >
      <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="title text-lg">
            {title}
          </h2>
          <button
            type="button"
            className="btn btn-neutral min-h-11 min-w-11 px-2.5"
            aria-label="Fermer"
            onClick={() => dialogRef.current?.close()}
          >
            <CloseIcon size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/**
 * Opens a dialog; its content is remounted at each opening, so a form starts
 * again from the saved values, without the errors of the last attempt.
 */
function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState(0);
  const open = () => {
    setSession((value) => value + 1);
    ref.current?.showModal();
  };
  const close = useCallback(() => ref.current?.close(), []);
  return { ref, session, open, close };
}

function DialogForm({
  action,
  onDone,
  children,
}: {
  action: FormAction;
  onDone: () => void;
  children: (fields: Partial<Record<string, string>>) => ReactNode;
}) {
  const form = useActionForm(action);
  const { state } = form;
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <Form form={form} className="flex flex-col gap-4" noValidate errorPopup={false}>
      <FormError message={state.error} />
      {children(state.fields ?? {})}
    </Form>
  );
}

/** One profile field, shown as text with a pencil that opens its edit dialog. */
export function EditableField({
  label,
  value,
  name,
  action,
  autoComplete,
}: {
  label: string;
  value: string;
  /** Form field name of the value. */
  name: string;
  action: FormAction;
  autoComplete?: string;
}) {
  const dialog = useDialog();
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="flex min-w-0 grow flex-col">
        <span className="label">{label}</span>
        <span className="truncate text-[17px] font-medium">{value || '—'}</span>
      </div>
      <button
        type="button"
        className="btn btn-neutral min-h-11 min-w-11 px-2.5"
        aria-label={`Modifier : ${label.toLocaleLowerCase('fr')}`}
        onClick={dialog.open}
      >
        <PencilIcon size={20} />
      </button>
      <Dialog dialogRef={dialog.ref} title={`Modifier ${label.toLocaleLowerCase('fr')}`}>
        <DialogForm key={dialog.session} action={action} onDone={dialog.close}>
          {(fields) => (
            <>
              <TextField
                label={label}
                name={name}
                defaultValue={value}
                autoComplete={autoComplete}
                maxLength={60}
                error={fields[name]}
                autoFocus
                required
              />
              <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
            </>
          )}
        </DialogForm>
      </Dialog>
    </div>
  );
}

/** The phone number, with a pencil opening the dialog that changes it (password required). */
export function PhoneField({ phone, action }: { phone: string; action: FormAction }) {
  const dialog = useDialog();
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="flex min-w-0 grow flex-col">
        <span className="label">Téléphone</span>
        <span className="text-[17px] font-medium tabular-nums">{phone}</span>
        <span className="label">Votre numéro sert à vous connecter.</span>
      </div>
      <button
        type="button"
        className="btn btn-neutral min-h-11 min-w-11 px-2.5"
        aria-label="Modifier : téléphone"
        onClick={dialog.open}
      >
        <PencilIcon size={20} />
      </button>
      <Dialog dialogRef={dialog.ref} title="Modifier mon numéro">
        <DialogForm key={dialog.session} action={action} onDone={dialog.close}>
          {(fields) => (
            <>
              <TextField
                label="Nouveau numéro"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="01 97 00 00 01"
                hint="Vous vous connecterez désormais avec ce numéro."
                error={fields.phone}
                autoFocus
                required
              />
              <TextField
                label="Mot de passe actuel"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                error={fields.currentPassword}
                required
              />
              <SubmitButton pendingLabel="Enregistrement…">Changer de numéro</SubmitButton>
            </>
          )}
        </DialogForm>
      </Dialog>
    </div>
  );
}

/**
 * The email address, where password reset codes go. Its dialog has two
 * steps: the address and the password, then the code sent to that address.
 */
export function EmailField({
  email,
  requestAction,
  confirmAction,
}: {
  email: string | null;
  requestAction: FormAction;
  confirmAction: FormAction;
}) {
  const dialog = useDialog();
  const title = email === null ? 'Ajouter une adresse e-mail' : 'Modifier mon adresse e-mail';
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="flex min-w-0 grow flex-col">
        <span className="label">Adresse e-mail</span>
        {email === null ? (
          <>
            <span className="text-[17px] font-medium">—</span>
            <span className="text-[13px] font-medium text-late">
              Ajoutez-en une pour pouvoir récupérer votre mot de passe.
            </span>
          </>
        ) : (
          <>
            <span className="truncate text-[17px] font-medium">{email}</span>
            <span className="label">Sert à récupérer votre mot de passe.</span>
          </>
        )}
      </div>
      <button
        type="button"
        className="btn btn-neutral min-h-11 min-w-11 px-2.5"
        aria-label={email === null ? 'Ajouter : adresse e-mail' : 'Modifier : adresse e-mail'}
        onClick={dialog.open}
      >
        <PencilIcon size={20} />
      </button>
      <Dialog dialogRef={dialog.ref} title={title}>
        <EmailSteps
          key={dialog.session}
          requestAction={requestAction}
          confirmAction={confirmAction}
          onDone={dialog.close}
        />
      </Dialog>
    </div>
  );
}

function EmailSteps({
  requestAction,
  confirmAction,
  onDone,
}: {
  requestAction: FormAction;
  confirmAction: FormAction;
  onDone: () => void;
}) {
  const [address, setAddress] = useState('');
  // Set once the code is sent: the address it went to.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const codeSent = useCallback(() => {
    setSentTo(address.trim());
  }, [address]);

  if (sentTo === null) {
    return (
      <DialogForm key="address" action={requestAction} onDone={codeSent}>
        {(fields) => (
          <>
            <TextField
              label="Adresse e-mail"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="awa@exemple.com"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
              }}
              hint="Nous y enverrons un code pour la confirmer."
              error={fields.email}
              autoFocus
              required
            />
            <TextField
              label="Mot de passe actuel"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              error={fields.currentPassword}
              required
            />
            <SubmitButton pendingLabel="Envoi du code…">Recevoir un code</SubmitButton>
          </>
        )}
      </DialogForm>
    );
  }
  return (
    <DialogForm key="code" action={confirmAction} onDone={onDone}>
      {(fields) => (
        <>
          <p className="m-0 text-ink-soft">
            Un code vient d’être envoyé à{' '}
            <strong className="text-ink [overflow-wrap:anywhere]">{sentTo}</strong>. Pensez à
            regarder dans les courriers indésirables.
          </p>
          <CodeField error={fields.code} />
          <SubmitButton pendingLabel="Confirmation…">Confirmer l’adresse</SubmitButton>
          <button
            type="button"
            className="btn min-h-11 bg-transparent px-3 text-[15px] text-brand hover:bg-brand-soft"
            onClick={() => {
              setSentTo(null);
            }}
          >
            Changer d’adresse ou renvoyer un code
          </button>
        </>
      )}
    </DialogForm>
  );
}

/** "Changer mon mot de passe": current password, new one, then confirmation. */
export function ChangePasswordButton({ action }: { action: FormAction }) {
  const dialog = useDialog();
  return (
    <>
      <button
        type="button"
        className="btn btn-secondary w-full max-lg:bg-brand-soft"
        onClick={dialog.open}
      >
        <LockIcon size={20} />
        Changer mon mot de passe
      </button>
      <Dialog dialogRef={dialog.ref} title="Changer mon mot de passe">
        <DialogForm key={dialog.session} action={action} onDone={dialog.close}>
          {(fields) => (
            <>
              <TextField
                label="Mot de passe actuel"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                error={fields.currentPassword}
                autoFocus
                required
              />
              <NewPasswordFields
                name="newPassword"
                label="Nouveau mot de passe"
                confirmLabel="Confirmer le nouveau mot de passe"
                fields={fields}
              />
              <p className="label">
                Vous serez déconnecté de tous vos appareils et devrez vous reconnecter.
              </p>
              <SubmitButton pendingLabel="Changement…">Changer le mot de passe</SubmitButton>
            </>
          )}
        </DialogForm>
      </Dialog>
    </>
  );
}

/** Longest side sent to the server: enough for a 256 px avatar, light on mobile data. */
const UPLOAD_MAX_SIDE = 1024;

/**
 * Decodes the chosen picture (upright, whatever the EXIF orientation), and
 * re-encodes it as a JPEG of at most {@link UPLOAD_MAX_SIDE} pixels. Phones
 * produce 3–8 MB photos; this sends a few hundred kilobytes instead.
 */
async function downscale(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Encoding failed'));
      },
      'image/jpeg',
      0.88,
    );
  });
}

const UNREADABLE_PHOTO = 'Cette image est illisible. Choisissez une autre photo.';

function PhotoForm({
  name,
  src,
  uploadAction,
  removeAction,
  onDone,
}: {
  name: string;
  src: string | null;
  uploadAction: FormAction;
  removeAction: FormAction;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState(uploadAction, INITIAL);
  const remove = useActionForm(removeAction, 'Retirer votre photo de profil ?');
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const inputId = useId();

  useEffect(() => {
    if (state.ok || remove.state.ok) onDone();
  }, [state, remove.state, onDone]);

  // Free the preview when it is replaced or the dialog closes.
  useEffect(() => {
    if (!photo) return;
    return () => {
      URL.revokeObjectURL(photo.url);
    };
  }, [photo]);

  const shown = photo?.url ?? src;
  const error = readError ?? state.error ?? remove.state.error;

  return (
    <div className="flex flex-col gap-4">
      <FormError message={error ?? undefined} />
      <div className="flex justify-center">
        {shown ? (
          // A local preview (blob URL): next/image does not apply.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className="avatar size-40 object-cover" />
        ) : (
          <Avatar name={name} me size={160} />
        )}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!photo) return;
          const data = new FormData();
          data.set('photo', new File([photo.blob], 'photo.jpg', { type: 'image/jpeg' }));
          startTransition(() => {
            formAction(data);
          });
        }}
      >
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="sr-only"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              const blob = await downscale(file);
              setReadError(null);
              setPhoto({ blob, url: URL.createObjectURL(blob) });
            } catch {
              setReadError(UNREADABLE_PHOTO);
            }
          }}
        />
        <label htmlFor={inputId} className="btn btn-secondary">
          <CameraIcon size={20} />
          {shown ? 'Choisir une autre photo' : 'Choisir une photo'}
        </label>
        {photo && (
          <PendingContext value={pending}>
            <SubmitButton pendingLabel="Envoi…">Enregistrer cette photo</SubmitButton>
          </PendingContext>
        )}
      </form>
      {src && !photo && (
        <Form form={remove} className="flex flex-col" errorPopup={false}>
          <SubmitButton className="btn btn-danger" pendingLabel="Suppression…">
            Retirer la photo
          </SubmitButton>
        </Form>
      )}
    </div>
  );
}

/** The profile picture, with a camera badge that opens the photo dialog. */
export function AvatarEditor({
  name,
  src,
  uploadAction,
  removeAction,
}: {
  name: string;
  src: string | null;
  uploadAction: FormAction;
  removeAction: FormAction;
}) {
  const dialog = useDialog();
  return (
    <>
      <button
        type="button"
        className="relative shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0"
        aria-label={src ? 'Changer la photo de profil' : 'Ajouter une photo de profil'}
        onClick={dialog.open}
      >
        <Avatar name={name} me size={72} src={src} />
        <span className="absolute -right-0.5 -bottom-0.5 flex size-7 items-center justify-center rounded-full border-2 border-white bg-brand text-white">
          <CameraIcon size={15} />
        </span>
      </button>
      <Dialog dialogRef={dialog.ref} title="Photo de profil">
        <PhotoForm
          key={dialog.session}
          name={name}
          src={src}
          uploadAction={uploadAction}
          removeAction={removeAction}
          onDone={dialog.close}
        />
      </Dialog>
    </>
  );
}

/** "Supprimer mon compte": says what is erased, then asks for the password. */
export function DeleteAccountButton({ action }: { action: FormAction }) {
  const dialog = useDialog();
  return (
    <>
      <button
        type="button"
        className="btn btn-danger w-full max-lg:bg-late-soft"
        onClick={dialog.open}
      >
        <TrashIcon size={20} />
        Supprimer mon compte
      </button>
      <Dialog dialogRef={dialog.ref} title="Supprimer mon compte">
        <DialogForm key={dialog.session} action={action} onDone={dialog.close}>
          {(fields) => (
            <>
              <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-ink-soft marker:text-late">
                <li>
                  Votre nom, votre numéro, votre photo et votre mot de passe sont effacés
                  définitivement.
                </li>
                <li>
                  Dans vos anciennes tontines, vous apparaîtrez comme « Compte supprimé ». Le
                  journal garde les actions passées, qui ne peuvent pas être réécrites.
                </li>
                <li>
                  Impossible tant que vous faites partie d’une tontine en préparation ou en cours.
                </li>
              </ul>
              <TextField
                label="Mot de passe actuel"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                error={fields.currentPassword}
                autoFocus
                required
              />
              <SubmitButton className="btn btn-danger-solid" pendingLabel="Suppression…">
                Supprimer définitivement
              </SubmitButton>
            </>
          )}
        </DialogForm>
      </Dialog>
    </>
  );
}
