import { useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { GRAPHQL_URL } from '../lib/apollo';
import { useAuth } from '../lib/auth';
import { DEMO_USERS, LOGIN } from '../lib/graphql';
import type { AuthPayload, User } from '../types';
import { Avatar } from './Avatar';

export function LoginScreen() {
  const { signIn } = useAuth();
  const { data, loading, error } = useQuery<{ demoUsers: User[] }>(
    DEMO_USERS,
    { fetchPolicy: 'cache-and-network' },
  );
  const [login] = useMutation<{ login: AuthPayload }>(LOGIN);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  async function handleSelect(user: User) {
    setBusyId(user.id);
    setLoginError(null);
    try {
      const result = await login({ variables: { userId: user.id } });
      const payload = result.data?.login;
      if (payload) signIn(payload.token, payload.user);
    } catch (caught) {
      setLoginError(
        caught instanceof Error ? caught.message : 'Could not sign in.',
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="login">
      <section className="login__card">
        <header className="login__header">
          <span className="brand-mark brand-mark--large" aria-hidden="true">
            G
          </span>
          <div>
            <h1>Gradual Community</h1>
            <p>Choose a demo account to jump into the conversation.</p>
          </div>
        </header>

        {error && (
          <div className="login__error" role="alert">
            Can't reach the API at {GRAPHQL_URL}. Start the server, then reload.
          </div>
        )}
        {loginError && (
          <div className="login__error" role="alert">
            {loginError}
          </div>
        )}

        <div className="login__grid">
          {loading && !data && (
            <div className="login__hint">Loading demo accounts…</div>
          )}

          {data?.demoUsers.map((user) => (
            <button
              key={user.id}
              type="button"
              className="login__user"
              disabled={busyId !== null}
              onClick={() => void handleSelect(user)}
            >
              <Avatar user={user} size={42} />
              <span className="login__user-text">
                <strong>{user.name}</strong>
                <small>{user.title}</small>
              </span>
              {busyId === user.id && (
                <span className="login__spinner" aria-label="Signing in" />
              )}
            </button>
          ))}
        </div>

        <footer className="login__footer">
          No password needed — this demo ships with seeded community data.
        </footer>
      </section>
    </main>
  );
}
