import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import type { z } from 'zod';
import { ApiProblem, ApiUnavailable } from './api';

import type { ActionState } from './action-state';

export type { ActionState };

export const NETWORK_ERROR = 'Connexion impossible. Vérifiez votre réseau, puis réessayez.';

/** French messages for invalid fields, by field name. */
const FIELD_MESSAGES: Readonly<Record<string, string>> = {
  phone: 'Entrez un numéro béninois valide, par exemple 01 97 00 00 01.',
  password: 'Le mot de passe ne remplit pas toutes les conditions ci-dessus.',
  newPassword: 'Le mot de passe ne remplit pas toutes les conditions ci-dessus.',
  currentPassword: 'Entrez votre mot de passe actuel.',
  firstName: 'Entrez votre ou vos prénoms.',
  lastName: 'Entrez votre nom.',
  code: 'Entrez le code à 6 chiffres reçu par e-mail.',
  email: 'Entrez une adresse e-mail valide, par exemple awa@exemple.com.',
  identifier: 'Entrez votre numéro (par exemple 01 97 00 00 01) ou votre adresse e-mail.',
  confirmPassword: 'Les deux mots de passe ne correspondent pas.',
  name: 'Donnez un nom à la tontine (3 à 80 caractères).',
  contributionAmount:
    'Entrez un montant entier entre 500\u00a0FCFA et 5\u00a0000\u00a0000\u00a0FCFA.',
  startDate: 'Choisissez une date de début.',
  frequency: 'Choisissez un intervalle de 1 à 31 jours, 1 à 12 semaines ou 1 à 12 mois.',
  payoutOrderMode: 'Choisissez un ordre de passage.',
  gracePeriodDays: 'Le délai de grâce doit rester plus court qu’un tour (14 jours au plus).',
  method: 'Choisissez un moyen de paiement.',
  reference: 'La référence fait au plus 64 caractères.',
  reason: 'Expliquez le rejet en 3 à 280 caractères.',
};

const fieldMessage = (field: string) => FIELD_MESSAGES[field] ?? 'Valeur invalide.';

/** Validates form input with a contract schema, with French messages per field. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  input: unknown,
): { ok: true; data: z.output<S> } | { ok: false; state: ActionState } {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? '');
    fields[field] ??= fieldMessage(field);
  }
  return { ok: false, state: { error: 'Vérifiez les champs signalés.', fields } };
}

/**
 * Runs the body of a server action and turns API errors into form state.
 * Redirects (and other Next.js control flow) pass through untouched.
 */
export async function attempt(body: () => Promise<ActionState | undefined>): Promise<ActionState> {
  try {
    return (await body()) ?? {};
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ApiProblem) {
      const fields: Record<string, string> = {};
      for (const { path } of error.fieldErrors) {
        const field = path.split('.').at(-1) ?? '';
        fields[field] ??= fieldMessage(field);
      }
      return { error: error.message, ...(Object.keys(fields).length > 0 ? { fields } : {}) };
    }
    if (error instanceof ApiUnavailable) return { error: NETWORK_ERROR };
    throw error;
  }
}

export const formText = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
};
