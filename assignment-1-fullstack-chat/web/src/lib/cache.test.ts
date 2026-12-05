import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { describe, expect, it, vi } from 'vitest';
import {
  applyConversationActivity,
  markMessageDeletedInCache,
} from './cache';
import {
  clearSession,
  handleGraphQLErrors,
  onAuthInvalidated,
  persistSession,
  readStoredToken,
} from './apollo';
import { CONVERSATIONS } from './graphql';
import type { Conversation, Message, User } from '../types';

const jenny: User & { __typename: 'User' } = {
  __typename: 'User',
  id: 'u-jenny',
  name: 'Jenny White',
  username: 'jenny',
  title: 'Community Manager',
  avatarColor: '#F59E0B',
};

const devon: User & { __typename: 'User' } = {
  __typename: 'User',
  id: 'u-devon',
  name: 'Devon Lane',
  username: 'devon',
  title: 'Developer Advocate',
  avatarColor: '#60A5FA',
};

function makeClient(initialConversations: (Conversation & { __typename: 'Conversation' })[]) {
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: ApolloLink.empty(),
  });
  client.writeQuery({
    query: CONVERSATIONS,
    data: { conversations: initialConversations },
  });
  return client;
}

describe('cache and session resilience', () => {
  it('decrements unreadCount idempotently when another member deletes a message in an inactive conversation', () => {
    const baseConversation: Conversation & { __typename: 'Conversation' } = {
      __typename: 'Conversation',
      id: 'c1',
      kind: 'channel',
      name: 'General',
      members: [jenny, devon],
      lastMessage: null,
      unreadCount: 0,
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    const client = makeClient([baseConversation]);

    const incoming: Message & { __typename: 'Message' } = {
      __typename: 'Message',
      id: 'm1',
      conversationId: 'c1',
      author: devon,
      content: 'Short-lived message',
      createdAt: '2026-12-01T10:01:00.000Z',
      replyTo: null,
      mentions: [],
      deleted: false,
    };

    applyConversationActivity(client, incoming, {
      activeUserId: jenny.id,
      active: false,
    });

    expect(
      client.readQuery<{ conversations: Conversation[] }>({
        query: CONVERSATIONS,
      })?.conversations[0].unreadCount,
    ).toBe(1);

    markMessageDeletedInCache(client, 'm1', 'c1', {
      authorId: devon.id,
      activeUserId: jenny.id,
      active: false,
    });

    const afterFirst = client.readQuery<{ conversations: Conversation[] }>({
      query: CONVERSATIONS,
    })?.conversations[0];
    expect(afterFirst?.unreadCount).toBe(0);
    expect(afterFirst?.lastMessage?.deleted).toBe(true);

    // Duplicate delivery of the same deletion event must not underflow or double-decrement.
    markMessageDeletedInCache(client, 'm1', 'c1', {
      authorId: devon.id,
      activeUserId: jenny.id,
      active: false,
    });
    expect(
      client.readQuery<{ conversations: Conversation[] }>({
        query: CONVERSATIONS,
      })?.conversations[0].unreadCount,
    ).toBe(0);
  });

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
