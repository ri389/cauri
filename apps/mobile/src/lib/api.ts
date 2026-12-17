import { ApiProblem, ApiUnavailable, createApiClient } from './api-client';
import { apiBaseUrl } from './config';
import { secureTokenStore } from './token-store';

type Listener = () => void;
const sessionLostListeners = new Set<Listener>();

/** The app's single API client: one session, one refresh at a time. */
export const api = createApiClient({
  baseUrl: apiBaseUrl(),
  store: secureTokenStore,
  onSessionLost: () => {
    for (const listener of sessionLostListeners) listener();
  },
});

/** Called when the session ends on its own (expired, revoked elsewhere). */
export function onSessionLost(listener: Listener): () => void {
  sessionLostListeners.add(listener);
  return () => {
    sessionLostListeners.delete(listener);
  };
}

export { ApiProblem, ApiUnavailable };
export { NETWORK_ERROR, errorMessage } from './errors';
