import { describe, expect, it, vi } from 'vitest';
import {
  clearSession,
  handleGraphQLErrors,
  onAuthInvalidated,
  persistSession,
  readStoredToken,
} from './apollo';
import type { User } from '../types';

const jenny: User = {
  id: 'u-jenny',
  name: 'Jenny White',
  username: 'jenny',
  title: 'Community Manager',
  avatarColor: '#F59E0B',
};

describe('session resilience', () => {
  it('clears stored session and notifies subscribers on UNAUTHENTICATED GraphQL errors', () => {
    persistSession('stale-jwt', jenny);
    expect(readStoredToken()).toBe('stale-jwt');

    const listener = vi.fn();
    const unsubscribe = onAuthInvalidated(listener);

    handleGraphQLErrors([{ extensions: { code: 'UNAUTHENTICATED' } }]);

    expect(readStoredToken()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    clearSession();
  });
});
