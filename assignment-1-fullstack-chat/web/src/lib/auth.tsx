import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  apolloClient,
  clearSession,
  onAuthInvalidated,
  persistSession,
  readStoredToken,
  readStoredUser,
} from './apollo';
import type { User } from '../types';

interface AuthContextValue {
  token: string | null;
  user: User | null;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function initialSession(): { token: string | null; user: User | null } {
  const token = readStoredToken();
  const user = readStoredUser();
  if (!token || !user) return { token: null, user: null };
  return { token, user };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(initialSession);

  const signIn = useCallback((token: string, user: User) => {
    persistSession(token, user);
    setSession({ token, user });
  }, []);

  const signOut = useCallback(() => {
    clearSession();
    setSession({ token: null, user: null });
    apolloClient.clearStore().catch(() => undefined);
  }, []);

  useEffect(() => onAuthInvalidated(signOut), [signOut]);

  const value = useMemo(
    () => ({ ...session, signIn, signOut }),
    [session, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
