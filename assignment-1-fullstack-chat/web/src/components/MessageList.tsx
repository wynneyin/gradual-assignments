import { Fragment } from 'react';
import { formatDay } from '../lib/format';
import type { Message, User } from '../types';
import { MessageBubble } from './MessageBubble';

interface MessageListProps {
  messages: Message[];
  me: User;
  members: User[];
  loading: boolean;
  hasOlder?: boolean;
  loadingOlder?: boolean;
  onLoadOlder?: () => void;
  highlightedId?: string | null;
  onJumpToMessage?: (id: string) => void;
  onQuote: (message: Message) => void;
  onDelete: (message: Message) => void;
}

export function MessageList({
  messages,
  me,
  members,
  loading,
  hasOlder = false,
  loadingOlder = false,
  onLoadOlder,
  highlightedId = null,
  onJumpToMessage,
  onQuote,
  onDelete,
}: MessageListProps) {
  if (messages.length === 0) {
    return (
      <div className="messages-empty">
        {loading ? 'Loading messages…' : 'No messages yet. Say hello 👋'}
      </div>
    );
  }

  let previousDay = '';

  return (
    <div className="message-list">
      {hasOlder && onLoadOlder && (
        <div className="messages-older">
          <button
            type="button"
            className="messages-older__button"
            disabled={loadingOlder}
            onClick={onLoadOlder}
          >
            {loadingOlder ? 'Loading earlier messages…' : 'Load earlier messages'}
          </button>
        </div>
      )}
      {messages.map((message) => {
        const day = formatDay(message.createdAt);
        const showDivider = day !== previousDay;
        previousDay = day;

        return (
          <Fragment key={message.id}>
            {showDivider && (
              <div className="day-divider">
                <span>{day}</span>
              </div>
            )}
            <MessageBubble
              message={message}
              me={me}
              members={members}
              highlighted={highlightedId === message.id}
              onJumpToMessage={onJumpToMessage}
              onQuote={onQuote}
              onDelete={onDelete}
            />
          </Fragment>
        );
      })}
    </div>
  );
}
