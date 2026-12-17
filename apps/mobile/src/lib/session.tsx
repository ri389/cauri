import { userSchema, type AuthResponse, type User } from '@cauri/contracts';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, onSessionLost } from './api';

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  /** A session is stored but the account could not be loaded (no network, server error). */
  | { status: 'offline' }
  | { status: 'signedIn'; user: User };

interface SessionValue {
  state: SessionState;
  /** After sign-in, sign-up or a password reset. */
  signIn: (result: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  /** After a profile change answered with the updated account. */
  setUser: (user: User) => void;
  /** Loads the account again (pull to refresh, retry when offline). */
  reload: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

/**
 * What the stored session gives: the account, nothing stored, or a session
 * kept while the account cannot be loaded (offline, server error). A session
 * the API ended (revoked, expired) is no longer stored.
 */
async function loadSession(): Promise<SessionState> {
  if (!(await api.hasSession())) return { status: 'signedOut' };
  try {
    return { status: 'signedIn', user: await api.request('/me', { schema: userSchema }) };
  } catch {
    return (await api.hasSession()) ? { status: 'offline' } : { status: 'signedOut' };
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const reload = useCallback(async () => {
    const next = await loadSession();
    // A signed-in screen keeps showing the account it has when offline.
    setState((previous) =>
      next.status === 'offline' && previous.status === 'signedIn' ? previous : next,
    );
  }, []);

  useEffect(() => {
    let active = true;
    void loadSession().then((next) => {
      if (active) setState(next);
    });
    const stop = onSessionLost(() => {
      setState({ status: 'signedOut' });
    });
    return () => {
      active = false;
      stop();
    };
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      state,
      signIn: async ({ user, tokens }) => {
        await api.startSession(tokens);
        setState({ status: 'signedIn', user });
      },
      signOut: async () => {
        await api.endSession();
        setState({ status: 'signedOut' });
      },
      setUser: (user) => {
        setState({ status: 'signedIn', user });
      },
      reload,
    }),
    [state, reload],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** The signed-in account, for screens behind the session guard. */
export function useUser(): User {
  const { state } = useSession();
  if (state.status !== 'signedIn') throw new Error('useUser needs a signed-in session');
  return state.user;
}
