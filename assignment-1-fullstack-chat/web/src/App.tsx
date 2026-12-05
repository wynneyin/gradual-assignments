import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@apollo/client';
import { ChatPanel } from './components/ChatPanel';
import { ConversationList } from './components/ConversationList';
import { NavRail } from './components/NavRail';
import { TopBar } from './components/TopBar';
import { apolloClient } from './lib/apollo';
import { useAuth } from './lib/auth';
import {
  applyConversationActivity,
  appendMessageToCache,
  clearUnread,
  markMessageDeletedInCache,
} from './lib/cache';
import { CONVERSATIONS, MARK_READ } from './lib/graphql';
import { totalUnread } from './lib/format';
import { useSocket } from './lib/socket';
import type { Conversation, Message, User } from './types';

const SELECTED_KEY = 'gradual.selectedConversation';

function readSelectedConversation(): string | null {
  try {
    return window.localStorage.getItem(SELECTED_KEY);
  } catch {
    return null;
  }
}

export function ChatApp({ user }: { user: User }) {
  const { signOut } = useAuth();
  const socket = useSocket();
  const { data, loading, error } = useQuery<{ conversations: Conversation[] }>(
    CONVERSATIONS,
    { fetchPolicy: 'cache-and-network' },
  );
  const conversations = useMemo(
    () => data?.conversations ?? [],
    [data?.conversations],
  );

  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    readSelectedConversation,
  );
  const [showList, setShowList] = useState(true);
  const hasSeenConnect = useRef(socket?.connected ?? false);

  const selected =
    conversations.find((conversation) => conversation.id === selectedId) ??
    null;

  useEffect(() => {
    if (selected || conversations.length === 0) return;
    const preferred =
      conversations.find(
        (conversation) => conversation.name === 'Share Your Story',
      ) ?? conversations[0];
    setSelectedId(preferred.id);
  }, [conversations, selected]);

  useEffect(() => {
    if (!selectedId) return;
    try {
      window.localStorage.setItem(SELECTED_KEY, selectedId);
    } catch {
      // ignore
    }
  }, [selectedId]);

  const markConversationRead = useCallback((conversationId: string) => {
    clearUnread(apolloClient, conversationId);
    apolloClient
      .mutate({
        mutation: MARK_READ,
        variables: { conversationId },
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (selectedId) markConversationRead(selectedId);
  }, [selectedId, markConversationRead]);

  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (message: Message) => {
      appendMessageToCache(apolloClient, message);
      if (
        message.conversationId === selectedId &&
        message.author?.id !== user.id
      ) {
        markConversationRead(message.conversationId);
      }
    };

    const handleActivity = ({ message }: { message: Message }) => {
      const active = message.conversationId === selectedId;
      applyConversationActivity(apolloClient, message, {
        activeUserId: user.id,
        active,
      });
      if (active && message.author?.id !== user.id) {
        markConversationRead(message.conversationId);
      }
    };

    const handleDeleted = ({
      id,
      conversationId,
      authorId,
    }: {
      id: string;
      conversationId: string;
      authorId?: string;
    }) =>
      markMessageDeletedInCache(apolloClient, id, conversationId, {
        authorId,
        activeUserId: user.id,
        active: conversationId === selectedId,
      });

    const handleRead = ({ conversationId }: { conversationId: string }) => {
      clearUnread(apolloClient, conversationId);
    };

    const handleReconnect = () => {
      // The initial connect fires while the first Conversations query is still
      // in flight; refetching there can overwrite a just-cleared unread badge.
      if (!hasSeenConnect.current) {
        hasSeenConnect.current = true;
        return;
      }
      apolloClient
        .refetchQueries({ include: ['Conversations'] })
        .then(() => {
          if (selectedId) markConversationRead(selectedId);
        })
        .catch(() => undefined);
    };

    socket.on('message:new', handleNewMessage);
    socket.on('conversation:activity', handleActivity);
    socket.on('message:deleted', handleDeleted);
    socket.on('conversation:read', handleRead);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('message:new', handleNewMessage);
      socket.off('conversation:activity', handleActivity);
      socket.off('message:deleted', handleDeleted);
      socket.off('conversation:read', handleRead);
      socket.off('connect', handleReconnect);
    };
  }, [socket, selectedId, user.id, markConversationRead]);

  return (
    <div className="app">
      <TopBar
        user={user}
        filter={filter}
        onFilterChange={setFilter}
        onSignOut={signOut}
      />

      <div className={`app-body ${showList ? 'show-list' : ''}`.trim()}>
        <NavRail totalUnread={totalUnread(conversations)} />

        <ConversationList
          conversations={conversations}
          selectedId={selectedId}
          currentUserId={user.id}
          onSelect={(conversationId) => {
            setSelectedId(conversationId);
            setShowList(false);
          }}
          filter={filter}
          onFilterChange={setFilter}
          loading={loading}
          error={error?.message}
        />

        {selected ? (
          <ChatPanel
            conversation={selected}
            me={user}
            onBack={() => setShowList(true)}
          />
        ) : (
          <section className="chat-panel chat-panel--empty">
            <p>Select a conversation to start chatting.</p>
          </section>
        )}
      </div>
    </div>
  );
}
