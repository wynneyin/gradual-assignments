import { MockedProvider } from '@apollo/client/testing';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GraphQLError } from 'graphql';
import { describe, expect, it, vi } from 'vitest';
import { ChatPanel } from './ChatPanel';
import { MESSAGES, MESSAGE_LIMIT, SEND_MESSAGE } from '../lib/graphql';
import type { Conversation, User } from '../types';

const jenny: User = {
  id: 'u-jenny',
  name: 'Jenny White',
  username: 'jenny',
  title: 'Community Manager',
  avatarColor: '#F59E0B',
};

const conversation: Conversation = {
  id: 'c1',
  kind: 'channel',
  name: 'General',
  members: [jenny],
  lastMessage: null,
  unreadCount: 0,
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('ChatPanel error handling', () => {
  it('shows an inline alert and preserves composer text when sending fails', async () => {
    const user = userEvent.setup();
    const mocks = [
      {
        request: {
          query: MESSAGES,
          variables: { conversationId: 'c1', limit: MESSAGE_LIMIT },
        },
        result: { data: { messages: [] } },
      },
      {
        request: {
          query: SEND_MESSAGE,
          variables: {
            input: { conversationId: 'c1', content: 'Unsent draft' },
          },
        },
        result: {
          errors: [new GraphQLError('Message rejected by server.')],
        },
      },
    ];

    render(
      <MockedProvider mocks={mocks}>
        <ChatPanel conversation={conversation} me={jenny} onBack={vi.fn()} />
      </MockedProvider>,
    );

    const textarea = await screen.findByLabelText('Message');
    await user.type(textarea, 'Unsent draft');
    await user.keyboard('{Enter}');

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Message rejected by server/i,
      ),
    );
    expect(textarea).toHaveValue('Unsent draft');
  });
});
