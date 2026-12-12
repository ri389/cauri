'use server';

import {
  contributionSchema,
  declarePaymentBodySchema,
  formatFcfa,
  idempotencyKeySchema,
  payoutSchema,
  rejectDeclarationBodySchema,
} from '@cauri/contracts';
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, formText, parseForm, type ActionState } from '@/lib/actions';
import { flash } from '@/lib/session';

async function done(message: string, to?: string): Promise<ActionState> {
  await flash(message);
  revalidatePath('/', 'layout');
  if (to) redirect(to);
  return {};
}

/**
 * The key comes from the form, generated when the page was rendered: a retry
 * of the same form (double tap, flaky network) reuses it, and the API answers
 * with the first result instead of recording the payment twice.
 */
function idempotencyKeyOf(form: FormData): string {
  const key = idempotencyKeySchema.safeParse(formText(form, 'idempotencyKey'));
  return key.success ? key.data : randomUUID();
}

function paymentInput(form: FormData) {
  return parseForm(declarePaymentBodySchema, {
    method: formText(form, 'method'),
    reference: formText(form, 'reference'),
  });
}

export async function declarePayment(
  target: { contributionId: string; back: string },
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const input = paymentInput(form);
  if (!input.ok) return input.state;
  return attempt(async () => {
    await api(`/contributions/${target.contributionId}/declarations`, {
      method: 'POST',
      body: input.data,
      schema: contributionSchema,
      idempotencyKey: idempotencyKeyOf(form),
    });
    return done('Paiement déclaré. En attente de confirmation.', target.back);
  });
}

export async function recordPayment(_state: ActionState, form: FormData): Promise<ActionState> {
  const contributionId = formText(form, 'contributionId');
  if (contributionId === '') return { error: 'Choisissez le membre qui a payé.' };
  return attempt(async () => {
    const contribution = await api(`/contributions/${contributionId}/payments`, {
      method: 'POST',
      body: { method: 'CASH', reference: null },
      schema: contributionSchema,
      idempotencyKey: idempotencyKeyOf(form),
    });
    return done(`Paiement de ${contribution.displayName} enregistré`);
  });
}

export async function confirmDeclaration(
  declarationId: string,
  _state?: ActionState,
  _form?: FormData,
): Promise<ActionState> {
  return attempt(async () => {
    const contribution = await api(`/declarations/${declarationId}/confirm`, {
      method: 'POST',
      schema: contributionSchema,
    });
    return done(`Paiement de ${contribution.displayName} confirmé`);
  });
}

export async function rejectDeclaration(
  declarationId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const input = parseForm(rejectDeclarationBodySchema, { reason: formText(form, 'reason') });
  if (!input.ok) return input.state;
  return attempt(async () => {
    const contribution = await api(`/declarations/${declarationId}/reject`, {
      method: 'POST',
      body: input.data,
      schema: contributionSchema,
    });
    return done(`Déclaration de ${contribution.displayName} rejetée`);
  });
}

export async function recordPayout(
  roundId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const input = paymentInput(form);
  if (!input.ok) return input.state;
  return attempt(async () => {
    const payout = await api(`/rounds/${roundId}/payout`, {
      method: 'POST',
      body: input.data,
      schema: payoutSchema,
      idempotencyKey: idempotencyKeyOf(form),
    });
    return done(`Pot de ${formatFcfa(payout.amount)} versé (tour ${payout.roundNumber})`);
  });
}
