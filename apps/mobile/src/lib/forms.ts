import { fieldMessageFr, type ApiErrorCode } from '@cauri/contracts';
import type { z } from 'zod';
import { ApiProblem } from './api-client';
import { errorMessage } from './errors';

/** What a form shows after a failed attempt: a general message and per-field messages. */
export interface FormErrors {
  error?: string;
  fields: Partial<Record<string, string>>;
}

export const NO_ERRORS: FormErrors = { fields: {} };

export const CHECK_FIELDS = 'Vérifiez les champs signalés.';

/** Validates input with a contract schema, with the web site's French messages per field. */
export function validate<S extends z.ZodType>(
  schema: S,
  input: unknown,
): { ok: true; data: z.output<S> } | { ok: false; errors: FormErrors } {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? '');
    fields[field] ??= fieldMessageFr(field);
  }
  return { ok: false, errors: { error: CHECK_FIELDS, fields } };
}

/** API errors that are about one field: the message goes under that field too. */
const ERROR_FIELDS: Partial<Record<ApiErrorCode, string>> = {
  PHONE_ALREADY_REGISTERED: 'phone',
  EMAIL_ALREADY_USED: 'email',
  EMAIL_CODE_INVALID: 'code',
  RESET_CODE_INVALID: 'code',
};

/** The form state for an error thrown by an API call. */
export function formErrors(error: unknown): FormErrors {
  if (!(error instanceof ApiProblem)) return { error: errorMessage(error), fields: {} };
  const fields: Partial<Record<string, string>> = error.fields();
  const field = ERROR_FIELDS[error.code];
  if (field !== undefined) fields[field] = error.message;
  return { error: error.message, fields };
}
