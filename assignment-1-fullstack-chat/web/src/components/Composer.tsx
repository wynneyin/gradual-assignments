import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import {
  AtSign,
  Bold,
  Code2,
  Italic,
  Link2,
  List,
  SendHorizontal,
  Smile,
  X,
} from 'lucide-react';
import type { Message, User } from '../types';
import { Avatar } from './Avatar';

interface ComposerProps {
  members: User[];
  replyTo: Message | null;
  onCancelReply: () => void;
  onSend: (content: string) => Promise<boolean>;
  onTyping?: () => void;
  disabled?: boolean;
}

const TYPING_THROTTLE_MS = 1500;

interface MentionState {
  query: string;
  start: number;
}

export function Composer({
  members,
  replyTo,
  onCancelReply,
  onSend,
  onTyping,
  disabled = false,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [mention, setMention] = useState<MentionState | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingRef = useRef(0);

  const matches = useMemo(() => {
    if (!mention) return [];
    const query = mention.query.toLowerCase();
    return members
      .filter(
        (member) =>
          member.username.toLowerCase().includes(query) ||
          member.name.toLowerCase().includes(query),
      )
      .slice(0, 6);
  }, [mention, members]);

  useEffect(() => {
    setActiveIndex(0);
  }, [mention?.query]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
  }, [text]);

  function updateMention(value: string, caret: number) {
    const before = value.slice(0, caret);
    const match = /(^|\s)@([a-z0-9_]*)$/i.exec(before);
    if (!match) {
      setMention(null);
      return;
    }
    const query = match[2];
    setMention({ query, start: caret - query.length - 1 });
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    setText(value);
    updateMention(value, event.target.selectionStart ?? value.length);
    if (onTyping && value.trim()) {
      const now = Date.now();
      if (now - lastTypingRef.current >= TYPING_THROTTLE_MS) {
        lastTypingRef.current = now;
        onTyping();
      }
    }
  }

  function insertMention(member: User) {
    const element = textareaRef.current;
    const caret = element?.selectionStart ?? text.length;
    const start = mention?.start ?? caret;
    const next = `${text.slice(0, start)}@${member.username} ${text.slice(caret)}`;
    setText(next);
    setMention(null);

    const position = start + member.username.length + 2;
    requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (!node) return;
      node.focus();
      node.setSelectionRange(position, position);
    });
  }

  function wrap(before: string, after = before, placeholder = 'text') {
    const element = textareaRef.current;
    const start = element?.selectionStart ?? text.length;
    const end = element?.selectionEnd ?? start;
    const selected = text.slice(start, end) || placeholder;
    const next = `${text.slice(0, start)}${before}${selected}${after}${text.slice(end)}`;
    setText(next);

    requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (!node) return;
      node.focus();
      const position = start + before.length + selected.length;
      node.setSelectionRange(position, position);
    });
  }

  async function submit() {
    const content = text.trim();
    if (!content || disabled || sending) return;

    setSending(true);
    try {
      const sent = await onSend(content);
      if (sent) {
        setText('');
        setMention(null);
        lastTypingRef.current = 0;
        onCancelReply();
      }
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (mention && matches.length > 0) {
      if (event.key === 'Escape') {
        setMention(null);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % matches.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(
          (index) => (index - 1 + matches.length) % matches.length,
        );
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        insertMention(matches[activeIndex] ?? matches[0]);
        return;
      }
    }

    if (event.key === 'Escape' && replyTo) {
      event.preventDefault();
      onCancelReply();
      return;
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  return (
    <div className="composer">
      {mention && matches.length > 0 && (
        <div className="mention-menu" role="listbox" aria-label="Mention a member">
          {matches.map((member, index) => (
            <button
              key={member.id}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              className={`mention-menu__item ${index === activeIndex ? 'is-active' : ''}`.trim()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => insertMention(member)}
            >
              <Avatar user={member} size={26} />
              <span className="mention-menu__name">{member.name}</span>
              <span className="mention-menu__username">@{member.username}</span>
            </button>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="reply-preview">
          <Avatar user={replyTo.author} size={26} />
          <div className="reply-preview__body">
            <span className="reply-preview__author">
              Replying to {replyTo.author.name}
            </span>
            <span className="reply-preview__content">
              {replyTo.deleted ? 'Message deleted' : replyTo.content}
            </span>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cancel reply"
            onClick={onCancelReply}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className="composer__toolbar" role="toolbar" aria-label="Formatting">
        <button
          type="button"
          className="icon-button"
          title="Bold"
          aria-label="Bold"
          onClick={() => wrap('**', '**', 'bold text')}
        >
          <Bold size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Italic"
          aria-label="Italic"
          onClick={() => wrap('*', '*', 'italic text')}
        >
          <Italic size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Bullet list"
          aria-label="Bullet list"
          onClick={() => wrap('- ', '', '')}
        >
          <List size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Inline code"
          aria-label="Inline code"
          onClick={() => wrap('`', '`', 'code')}
        >
          <Code2 size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Link"
          aria-label="Link"
          onClick={() => wrap('[', '](https://)')}
        >
          <Link2 size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Mention"
          aria-label="Mention someone"
          onClick={() => {
            const element = textareaRef.current;
            const caret = element?.selectionStart ?? text.length;
            const next = `${text.slice(0, caret)}@${text.slice(caret)}`;
            setText(next);
            setMention({ query: '', start: caret });
            requestAnimationFrame(() => {
              element?.focus();
              element?.setSelectionRange(caret + 1, caret + 1);
            });
          }}
        >
          <AtSign size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          title="Emoji"
          aria-label="Insert emoji"
          onClick={() => wrap('', '', '🙂')}
        >
          <Smile size={16} />
        </button>
      </div>

      <div className="composer__row">
        <textarea
          ref={textareaRef}
          className="composer__input"
          value={text}
          placeholder="Write a message..."
          aria-label="Message"
          rows={1}
          disabled={disabled}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            window.setTimeout(() => setMention(null), 120);
          }}
        />
        <button
          type="button"
          className="composer__send"
          aria-label="Send message"
          disabled={!text.trim() || sending || disabled}
          onClick={() => void submit()}
        >
          <SendHorizontal size={18} />
        </button>
      </div>
    </div>
  );
}
