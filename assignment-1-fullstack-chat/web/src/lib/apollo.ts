import {
  ApolloClient,
  HttpLink,
  InMemoryCache,
  from,
} from '@apollo/client';
import { setContext } from '@apollo/client/link/context';
import { onError } from '@apollo/client/link/error';
import type { User } from '../types';

const TOKEN_KEY = 'gradual.token';
const USER_KEY = 'gradual.user';

export const GRAPHQL_URL =
  import.meta.env.VITE_GRAPHQL_URL ?? 'http://localhost:4000/graphql';
export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:4000';

export function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function readStoredUser(): User | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

let authToken: string | null = readStoredToken();

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function persistSession(token: string, user: User): void {
  authToken = token;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Storage can be unavailable in private browsing; the session still works.
  }
}

export function clearSession(): void {
  authToken = null;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch {
    // ignore
  }
}

const authInvalidatedListeners = new Set<() => void>();

export function onAuthInvalidated(listener: () => void): () => void {
  authInvalidatedListeners.add(listener);
  return () => {
    authInvalidatedListeners.delete(listener);
  };
}

export function handleGraphQLErrors(
  errors: readonly { extensions?: Record<string, unknown> }[] | undefined,
): void {
  if (!errors?.some((err) => err.extensions?.code === 'UNAUTHENTICATED')) {
    return;
  }
  clearSession();
  for (const listener of authInvalidatedListeners) {
    listener();
  }
}

const errorLink = onError(({ graphQLErrors }) => {
  handleGraphQLErrors(graphQLErrors);
});

const httpLink = new HttpLink({ uri: GRAPHQL_URL });

const authLink = setContext((_operation, { headers }) => ({
  headers: {
    ...headers,
    ...(authToken ? { authorization: `Bearer ${authToken}` } : {}),
  },
}));

export const apolloClient = new ApolloClient({
  link: from([errorLink, authLink, httpLink]),
  cache: new InMemoryCache(),
});
