import { Quote as QuoteIcon, Trash2 } from 'lucide-react';
import { formatTime } from '../lib/format';
import type { Message, Quote, User } from '../types';
import { Avatar } from './Avatar';
import { RichText } from './RichText';

export function QuoteBlock({
  quote,
  onJump,
}: {
  quote: Quote;
  onJump?: (id: string) => void;
}) {
  const body = (
    <>
      <span className="quote-block__author">{quote.author.name}</span>
      <span className="quote-block__content">
        {quote.deleted ? 'Message deleted' : quote.content}
      </span>
    </>
  );

  if (onJump) {
    return (
      <button
        type="button"
        className="quote-block quote-block--interactive"
        onClick={() => onJump(quote.id)}
      >
        {body}
      </button>
    );
  }

  return <div className="quote-block">{body}</div>;
}

interface MessageBubbleProps {
  message: Message;
  me: User;
  members: User[];
  highlighted?: boolean;
  onQuote: (message: Message) => void;
  onDelete: (message: Message) => void;
  onJumpToMessage?: (id: string) => void;
}

export function MessageBubble({
  message,
  me,
  members,
  highlighted = false,
  onQuote,
  onDelete,
  onJumpToMessage,
}: MessageBubbleProps) {
  const author = message.author ?? {
    id: 'unknown',
    name: 'Unknown member',
    username: 'unknown',
    title: '',
    avatarColor: '#6b7280',
  };
  const own = author.id === me.id;
  const time = formatTime(message.createdAt);

  return (
    <article
      className={`message ${own ? 'message--own' : ''} ${highlighted ? 'message--highlighted' : ''}`.trim()}
      data-testid={`message-${message.id}`}
    >
      <Avatar user={author} size={36} className="message__avatar" />

      <div className="message__body">
        <header className="message__meta">
          <span className="message__author">{author.name}</span>
          <span className="message__time">{time}</span>
        </header>

        <div className="bubble">
          {message.replyTo && (
            <QuoteBlock quote={message.replyTo} onJump={onJumpToMessage} />
          )}

          {message.deleted ? (
            <span className="bubble__deleted">This message was deleted</span>
          ) : (
            <RichText content={message.content} members={members} />
          )}
        </div>

        <div className="message__actions">
          {!message.deleted && (
            <button
              type="button"
              className="message__action"
              aria-label="Quote message"
              title="Quote reply"
              onClick={() => onQuote(message)}
            >
              <QuoteIcon size={14} />
            </button>
          )}
          {own && !message.deleted && (
            <button
              type="button"
              className="message__action"
              aria-label="Delete message"
              title="Delete"
              onClick={() => onDelete(message)}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
