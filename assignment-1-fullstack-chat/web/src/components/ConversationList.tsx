import { Search } from 'lucide-react';
import { firstName, formatTime } from '../lib/format';
import type { Conversation } from '../types';
import { ConversationAvatar } from './ConversationAvatar';
import { UnreadBadge } from './UnreadBadge';

function previewText(conversation: Conversation): string {
  const message = conversation.lastMessage;
  if (!message) return 'No messages yet';
  if (message.deleted) return 'Message deleted';
  if (conversation.kind === 'dm') return message.content;
  const author = message.author?.name
    ? firstName(message.author.name)
    : 'Someone';
  return `${author}: ${message.content}`;
}

interface ConversationListProps {
  conversations: Conversation[];
  selectedId: string | null;
  currentUserId: string;
  onSelect: (conversationId: string) => void;
  filter: string;
  onFilterChange: (value: string) => void;
  loading: boolean;
  error?: string;
}

export function ConversationList({
  conversations,
  selectedId,
  currentUserId,
  onSelect,
  filter,
  onFilterChange,
  loading,
  error,
}: ConversationListProps) {
  const needle = filter.trim().toLowerCase();
  const visible = needle
    ? conversations.filter((conversation) =>
        `${conversation.name} ${conversation.lastMessage?.content ?? ''}`
          .toLowerCase()
          .includes(needle),
      )
    : conversations;

  return (
    <aside className="conversation-list" aria-label="Conversations">
      <div className="conversation-list__search">
        <Search size={16} aria-hidden="true" />
        <input
          value={filter}
          onChange={(event) => onFilterChange(event.target.value)}
          placeholder="Search"
          aria-label="Search conversations"
        />
      </div>

      {error && (
        <div className="conversation-list__error" role="alert">
          Can't reach the API. Make sure the server is running.
        </div>
      )}

      {loading && visible.length === 0 && (
        <div className="conversation-list__hint">Loading conversations…</div>
      )}

      {!loading && visible.length === 0 && (
        <div className="conversation-list__hint">No conversations found.</div>
      )}

      <div className="conversation-list__items">
        {visible.map((conversation) => {
          const unread = conversation.unreadCount > 0;
          const active = conversation.id === selectedId;
          const timestamp =
            conversation.lastMessage?.createdAt ?? conversation.updatedAt;

          return (
            <button
              key={conversation.id}
              type="button"
              className={`conversation ${active ? 'is-active' : ''} ${unread ? 'has-unread' : ''}`.trim()}
              onClick={() => onSelect(conversation.id)}
              aria-current={active ? 'true' : undefined}
            >
              <ConversationAvatar
                conversation={conversation}
                currentUserId={currentUserId}
              />

              <span className="conversation__body">
                <span className="conversation__top">
                  <span className="conversation__name">{conversation.name}</span>
                  <span className="conversation__time">
                    {formatTime(timestamp)}
                  </span>
                </span>
                <span className="conversation__bottom">
                  <span className="conversation__preview">
                    {previewText(conversation)}
                  </span>
                  <UnreadBadge count={conversation.unreadCount} />
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
