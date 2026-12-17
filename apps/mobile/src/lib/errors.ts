import { ApiProblem, ApiUnavailable } from './api-client';

export const NETWORK_ERROR = 'Connexion impossible. Vérifiez votre réseau, puis réessayez.';

/** A French message for any error thrown by an API call. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiProblem) return error.message;
  if (error instanceof ApiUnavailable) return NETWORK_ERROR;
  return 'Une erreur est survenue. Réessayez dans un instant.';
}
