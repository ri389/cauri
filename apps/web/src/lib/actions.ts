import 'server-only';
import { unstable_rethrow } from 'next/navigation';
import { fieldMessageFr } from '@cauri/contracts';
import type { z } from 'zod';
import { ApiProblem, ApiUnavailable } from './api';

import type { ActionState } from './action-state';

export type { ActionState };

export const NETWORK_ERROR = 'Connexion impossible. Vérifiez votre réseau, puis réessayez.';

const fieldMessage = fieldMessageFr;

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
