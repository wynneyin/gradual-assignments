import type { ApolloClient } from '@apollo/client';
import { CONVERSATIONS, MESSAGES, MESSAGE_LIMIT } from './graphql';
import type { Conversation, Message } from '../types';

interface ConversationsData {
  conversations: Conversation[];
}

export function appendMessageToCache(
  client: ApolloClient,
  message: Message,
): void {
  client.cache.updateQuery<{ messages: Message[] }>(
    {
      query: MESSAGES,
      variables: { conversationId: message.conversationId, limit: MESSAGE_LIMIT },
    },
    (data) => {
      if (!data) return data;
      if (data.messages.some((existing) => existing.id === message.id)) {
        return data;
      }
      return { messages: [...data.messages, message] };
    },
  );
}

const processedDeletions = new WeakMap<ApolloClient<object>, Set<string>>();

function deletionSet(client: ApolloClient<object>): Set<string> {
  let seen = processedDeletions.get(client);
  if (!seen) {
    seen = new Set<string>();
    processedDeletions.set(client, seen);
  }
  return seen;
}

export function markMessageDeletedInCache(
  client: ApolloClient<object>,
  id: string,
  conversationId: string,
  options?: {
    authorId?: string;
    activeUserId?: string;
    active?: boolean;
  },
): void {
  const seen = deletionSet(client);
  const firstSeen = !seen.has(id);
  seen.add(id);

  const cached = client.readQuery<{ messages: Message[] }>({
    query: MESSAGES,
    variables: { conversationId, limit: MESSAGE_LIMIT },
  });

  if (cached) {
    client.writeQuery({
      query: MESSAGES,
      variables: { conversationId, limit: MESSAGE_LIMIT },
      data: {
        messages: cached.messages.map((message) =>
          message.id === id
            ? { ...message, deleted: true, content: '' }
            : message,
        ),
      },
    });
  }

  const conversations = client.readQuery<ConversationsData>({
    query: CONVERSATIONS,
  });
  if (!conversations) return;

  const shouldDecrementUnread = Boolean(
    firstSeen &&
      options &&
      !options.active &&
      options.authorId &&
      options.authorId !== options.activeUserId,
  );

  let changed = false;
  const next = conversations.conversations.map((conversation) => {
    if (conversation.id !== conversationId) return conversation;

    const isLast = conversation.lastMessage?.id === id;
    const nextUnread =
      shouldDecrementUnread && conversation.unreadCount > 0
        ? conversation.unreadCount - 1
        : conversation.unreadCount;

    if (!isLast && nextUnread === conversation.unreadCount) {
      return conversation;
    }

    changed = true;
    return {
      ...conversation,
      unreadCount: nextUnread,
      lastMessage:
        isLast && conversation.lastMessage
          ? {
              ...conversation.lastMessage,
              deleted: true,
              content: '',
            }
          : conversation.lastMessage,
    };
  });

  if (changed) {
    client.writeQuery({ query: CONVERSATIONS, data: { conversations: next } });
  }
}

export function clearUnread(
  client: ApolloClient,
  conversationId: string,
): void {
  const cached = client.readQuery<ConversationsData>({
    query: CONVERSATIONS,
  });
  if (!cached) return;

  client.writeQuery({
    query: CONVERSATIONS,
    data: {
      conversations: cached.conversations.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, unreadCount: 0 }
          : conversation,
      ),
    },
  });
}

export function applyConversationActivity(
  client: ApolloClient,
  message: Message,
  options: { activeUserId: string; active: boolean },
): void {
  const cached = client.readQuery<ConversationsData>({
    query: CONVERSATIONS,
  });
  if (!cached) return;

  const existing = cached.conversations.find(
    (conversation) => conversation.id === message.conversationId,
  );
  if (!existing) return;

  const isMine = message.author?.id === options.activeUserId;
  const unreadCount = options.active
    ? 0
    : isMine
      ? existing.unreadCount
      : existing.unreadCount + 1;

  const updated: Conversation = {
    ...existing,
    lastMessage: message,
    updatedAt: message.createdAt,
    unreadCount,
  };

  client.writeQuery({
    query: CONVERSATIONS,
    data: {
      conversations: [
        updated,
        ...cached.conversations.filter(
          (conversation) => conversation.id !== message.conversationId,
        ),
      ],
    },
  });
}
