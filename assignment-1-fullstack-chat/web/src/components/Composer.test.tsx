import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Composer } from './Composer';
import type { Message, User } from '../types';

const members: User[] = [
  {
    id: 'u1',
    name: 'Lynne Chen',
    username: 'lynne',
    title: 'Community Programs',
    avatarColor: '#FB7185',
  },
  {
    id: 'u2',
    name: 'Devon Lane',
    username: 'devon',
    title: 'Developer Advocate',
    avatarColor: '#60A5FA',
  },
];

const reply: Message = {
  id: 'q1',
  conversationId: 'c1',
  author: members[1],
  content: 'Original message',
  createdAt: new Date().toISOString(),
  replyTo: null,
  mentions: [],
  deleted: false,
};

function setup(props: Partial<ComponentProps<typeof Composer>> = {}) {
  const onSend = vi.fn().mockResolvedValue(true);
  const onCancelReply = vi.fn();
  render(
    <Composer
      members={members}
      replyTo={null}
      onCancelReply={onCancelReply}
      onSend={onSend}
      {...props}
    />,
  );
  return { onSend, onCancelReply };
}

describe('Composer', () => {
  it('sends on Enter', async () => {
    const user = userEvent.setup();
    const { onSend } = setup();

    const textarea = screen.getByLabelText('Message');
    await user.type(textarea, 'Hello team');
    await user.keyboard('{Enter}');

    await waitFor(() => expect(onSend).toHaveBeenCalledWith('Hello team'));
    await waitFor(() => expect(textarea).toHaveValue(''));
  });

  it('inserts a newline on Shift+Enter instead of sending', () => {
    const { onSend } = setup();
    const textarea = screen.getByLabelText('Message');

    fireEvent.change(textarea, { target: { value: 'Line one' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('shows mention suggestions and inserts a username', async () => {
    const user = userEvent.setup();
    setup();

    const textarea = screen.getByLabelText('Message');
    await user.type(textarea, 'Hi @lyn');

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Lynne Chen/ }));

    expect(textarea).toHaveValue('Hi @lynne ');
  });

  it('renders the quote preview and can cancel it', async () => {
    const user = userEvent.setup();
    const { onCancelReply } = setup({ replyTo: reply });

    expect(screen.getByText('Replying to Devon Lane')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Cancel reply'));
    expect(onCancelReply).toHaveBeenCalled();
  });

  it('disables the send button when empty', () => {
    setup();

    expect(screen.getByLabelText('Send message')).toBeDisabled();
  });

  it('throttles typing notifications while composing', async () => {
    const user = userEvent.setup();
    const onTyping = vi.fn();
    setup({ onTyping });

    const textarea = screen.getByLabelText('Message');
    await user.type(textarea, 'Hello');

    expect(onTyping).toHaveBeenCalledTimes(1);
  });

  it('cancels an active quote reply on Escape', async () => {
    const user = userEvent.setup();
    const { onCancelReply } = setup({ replyTo: reply });

    const textarea = screen.getByLabelText('Message');
    await user.click(textarea);
    await user.keyboard('{Escape}');

    expect(onCancelReply).toHaveBeenCalledTimes(1);
  });
});
