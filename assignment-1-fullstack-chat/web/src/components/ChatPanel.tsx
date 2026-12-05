import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { ArrowLeft, ChevronDown, Users } from 'lucide-react';
import { apolloClient } from '../lib/apollo';
import {
  appendMessageToCache,
  markMessageDeletedInCache,
} from '../lib/cache';
import {
  DELETE_MESSAGE,
  MESSAGES,
  MESSAGE_LIMIT,
  SEND_MESSAGE,
} from '../lib/graphql';
import { useSocket } from '../lib/socket';
import type { Conversation, Message, User } from '../types';
import { Avatar } from './Avatar';
import { Composer } from './Composer';
import { MessageList } from './MessageList';

interface ChatPanelProps {
  conversation: Conversation;
  me: User;
  onBack: () => void;
  pageSize?: number;
}

export function ChatPanel({
  conversation,
  me,
  onBack,
  pageSize = MESSAGE_LIMIT,
}: ChatPanelProps) {
  const socket = useSocket();
  const { data, loading, error, fetchMore } = useQuery<{ messages: Message[] }>(
    MESSAGES,
    {
      variables: { conversationId: conversation.id, limit: pageSize },
      fetchPolicy: 'cache-and-network',
    },
  );
  const messages = data?.messages ?? [];
  const lastMessageId = messages[messages.length - 1]?.id ?? null;

  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [olderExhausted, setOlderExhausted] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const membersRef = useRef<HTMLDivElement>(null);

  const [sendMessage] = useMutation<{ sendMessage: Message }>(SEND_MESSAGE);
  const [deleteMessage] = useMutation<{ deleteMessage: boolean }>(
    DELETE_MESSAGE,
  );

  useEffect(() => {
    setReplyTo(null);
    setMembersOpen(false);
    setSendError(null);
    setOlderExhausted(false);
    setLoadingOlder(false);
  }, [conversation.id]);

  useEffect(() => {
    if (!socket) return;
    socket.emit('conversation:join', { conversationId: conversation.id });
    return () => {
      socket.emit('conversation:leave', { conversationId: conversation.id });
    };
  }, [socket, conversation.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [conversation.id, lastMessageId]);

  useEffect(() => {
    if (!membersOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (
        membersRef.current &&
        !membersRef.current.contains(event.target as Node)
      ) {
        setMembersOpen(false);
      }
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [membersOpen]);

  async function handleSend(content: string): Promise<boolean> {
    setSendError(null);
    try {
      const result = await sendMessage({
        variables: {
          input: {
            conversationId: conversation.id,
            content,
            ...(replyTo ? { replyToId: replyTo.id } : {}),
          },
        },
      });
      if (result.errors?.length) {
        setSendError(result.errors[0].message);
        return false;
      }
      const message = result.data?.sendMessage;
      if (message) appendMessageToCache(apolloClient, message);
      setReplyTo(null);
      return true;
    } catch (caught) {
      setSendError(
        caught instanceof Error ? caught.message : 'Please try again.',
      );
      return false;
    }
  }

  async function handleLoadOlder() {
    const oldest = messages[0];
    if (!oldest || loadingOlder || olderExhausted) return;

    const container = scrollRef.current;
    const prevHeight = container?.scrollHeight ?? 0;
    const prevTop = container?.scrollTop ?? 0;

    setLoadingOlder(true);
    try {
      const result = await fetchMore({
        variables: {
          conversationId: conversation.id,
          before: oldest.createdAt,
          limit: pageSize,
        },
        updateQuery: (prev, { fetchMoreResult }) => {
          const older = fetchMoreResult?.messages ?? [];
          if (older.length === 0) return prev;
          const existingIds = new Set(prev.messages.map((item) => item.id));
          const uniqueOlder = older.filter((item) => !existingIds.has(item.id));
          return { messages: [...uniqueOlder, ...prev.messages] };
        },
      });
      const fetched = result.data?.messages ?? [];
      if (fetched.length < pageSize) {
        setOlderExhausted(true);
      }
      requestAnimationFrame(() => {
        const node = scrollRef.current;
        if (!node) return;
        node.scrollTop = prevTop + (node.scrollHeight - prevHeight);
      });
    } catch {
      // Next click can retry cleanly.
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleDelete(message: Message) {
    if (!window.confirm('Delete this message?')) return;
    try {
      await deleteMessage({ variables: { id: message.id } });
      markMessageDeletedInCache(
        apolloClient,
        message.id,
        message.conversationId,
      );
    } catch {
      // The socket event or the next refetch will reconcile the UI.
    }
  }

  return (
    <section
      className="chat-panel"
      aria-label={`Conversation ${conversation.name}`}
    >
      <header className="chat-panel__header">
        <div className="chat-panel__title">
          <button
            type="button"
            className="icon-button chat-panel__back"
            aria-label="Back to conversations"
            onClick={onBack}
          >
            <ArrowLeft size={18} />
          </button>
          <h1>{conversation.name}</h1>
          <span className="chat-panel__kind">
            {conversation.kind === 'channel' ? 'Channel' : 'Direct message'}
          </span>
        </div>

        <div className="chat-panel__members" ref={membersRef}>
          <button
            type="button"
            className="member-pill"
            aria-expanded={membersOpen}
            aria-label={`${conversation.members.length} members`}
            onClick={() => setMembersOpen((open) => !open)}
          >
            <Users size={15} />
            <span>{conversation.members.length}</span>
            <ChevronDown size={13} />
          </button>

          {membersOpen && (
            <div className="member-popover" role="dialog" aria-label="Members">
              {conversation.members.map((member) => (
                <div key={member.id} className="member-popover__row">
                  <Avatar user={member} size={30} />
                  <span className="member-popover__text">
                    <strong>{member.name}</strong>
                    <small>{member.title}</small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="chat-panel__messages" ref={scrollRef}>
        {error && (
          <div className="chat-panel__error" role="alert">
            Couldn't load messages: {error.message}
          </div>
        )}
        {sendError && (
          <div className="chat-panel__error" role="alert">
            Couldn't send message: {sendError}
          </div>
        )}
        <MessageList
          messages={messages}
          me={me}
          members={conversation.members}
          loading={loading}
          hasOlder={!olderExhausted && messages.length >= pageSize}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void handleLoadOlder()}
          onQuote={setReplyTo}
          onDelete={(message) => void handleDelete(message)}
        />
        <div ref={endRef} />
      </div>

      <Composer
        members={conversation.members}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        onSend={handleSend}
      />
    </section>
  );
}
