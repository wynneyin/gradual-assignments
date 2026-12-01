import { Fragment } from 'react';
import { formatDay } from '../lib/format';
import type { Message, User } from '../types';
import { MessageBubble } from './MessageBubble';

interface MessageListProps {
  messages: Message[];
  me: User;
  members: User[];
  loading: boolean;
  onQuote: (message: Message) => void;
  onDelete: (message: Message) => void;
}

export function MessageList({
  messages,
  me,
  members,
  loading,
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
              onQuote={onQuote}
              onDelete={onDelete}
            />
          </Fragment>
        );
      })}
    </div>
  );
}
