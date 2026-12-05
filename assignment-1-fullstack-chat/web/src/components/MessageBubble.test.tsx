import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MessageBubble } from './MessageBubble';
import type { Message, User } from '../types';

const me: User = {
  id: 'me',
  name: 'Jenny White',
  username: 'jenny',
  title: 'Community Manager',
  avatarColor: '#F59E0B',
};

const devon: User = {
  id: 'devon',
  name: 'Devon Lane',
  username: 'devon',
  title: 'Developer Advocate',
  avatarColor: '#60A5FA',
};

const message: Message = {
  id: 'm1',
  conversationId: 'c1',
  author: devon,
  content: 'Check out Vanilla Forums for free.',
  createdAt: new Date().toISOString(),
  replyTo: null,
  mentions: [],
  deleted: false,
};

function renderBubble(overrides: Partial<Message> = {}) {
  const onQuote = vi.fn();
  const onDelete = vi.fn();
  const onJumpToMessage = vi.fn();
  const utils = render(
    <MessageBubble
      message={{ ...message, ...overrides }}
      me={me}
      members={[me, devon]}
      onQuote={onQuote}
      onDelete={onDelete}
      onJumpToMessage={onJumpToMessage}
    />,
  );
  return { ...utils, onQuote, onDelete, onJumpToMessage };
}

describe('MessageBubble', () => {
  it('renders the author, time and content', () => {
    renderBubble();

    expect(screen.getByText('Devon Lane')).toBeInTheDocument();
    expect(
      screen.getByText('Check out Vanilla Forums for free.'),
    ).toBeInTheDocument();
  });

  it('renders a quoted message', () => {
    renderBubble({
      replyTo: {
        id: 'q1',
        content: 'Original announcement',
        author: me,
        deleted: false,
      },
    });

    expect(screen.getByText('Original announcement')).toBeInTheDocument();
    expect(screen.getAllByText('Jenny White')).not.toHaveLength(0);
  });

  it('shows a placeholder for deleted messages', () => {
    renderBubble({ content: '', deleted: true });

    expect(screen.getByText('This message was deleted')).toBeInTheDocument();
    expect(screen.queryByLabelText('Quote message')).toBeNull();
  });

  it('aligns messages sent by the current user', () => {
    const { container } = renderBubble({ author: me });

    expect(container.querySelector('.message--own')).not.toBeNull();
  });

  it('triggers quote and delete actions', async () => {
    const user = userEvent.setup();
    const { onQuote, onDelete } = renderBubble({ author: me });

    await user.click(screen.getByLabelText('Quote message'));
    await user.click(screen.getByLabelText('Delete message'));

    expect(onQuote).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }));
    expect(onDelete).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'm1' }),
    );
  });

  it('jumps to the original message when clicking a quote block', async () => {
    const user = userEvent.setup();
    const { onJumpToMessage } = renderBubble({
      replyTo: {
        id: 'q1',
        content: 'Original announcement',
        author: me,
        deleted: false,
      },
    });

    await user.click(screen.getByRole('button', { name: /Original announcement/i }));
    expect(onJumpToMessage).toHaveBeenCalledWith('q1');
  });
});
