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

  it('loads earlier messages using the before cursor and prepends them in order', async () => {
    const user = userEvent.setup();
    const makeMockMessage = (id: string, content: string, createdAt: string) => ({
      __typename: 'Message' as const,
      id,
      conversationId: 'c1',
      content,
      createdAt,
      deleted: false,
      author: { ...jenny, __typename: 'User' as const },
      replyTo: null,
      mentions: [],
    });

    const mocks = [
      {
        request: {
          query: MESSAGES,
          variables: { conversationId: 'c1', limit: 2 },
        },
        result: {
          data: {
            messages: [
              makeMockMessage('m2', 'Second message', '2026-12-01T10:02:00.000Z'),
              makeMockMessage('m3', 'Third message', '2026-12-01T10:03:00.000Z'),
            ],
          },
        },
      },
      {
        request: {
          query: MESSAGES,
          variables: {
            conversationId: 'c1',
            before: '2026-12-01T10:02:00.000Z',
            limit: 2,
          },
        },
        result: {
          data: {
            messages: [
              makeMockMessage('m1', 'First message', '2026-12-01T10:01:00.000Z'),
            ],
          },
        },
      },
    ];

    render(
      <MockedProvider mocks={mocks}>
        <ChatPanel
          conversation={conversation}
          me={jenny}
          onBack={vi.fn()}
          pageSize={2}
        />
      </MockedProvider>,
    );

    expect(await screen.findByText('Second message')).toBeInTheDocument();
    const loadOlderBtn = await screen.findByRole('button', {
      name: /Load earlier messages/i,
    });
    await user.click(loadOlderBtn);

    expect(await screen.findByText('First message')).toBeInTheDocument();
    const rendered = screen.getAllByTestId(/^message-/);
    expect(rendered.map((el) => el.getAttribute('data-testid'))).toEqual([
      'message-m1',
      'message-m2',
      'message-m3',
    ]);
    expect(
      screen.queryByRole('button', { name: /Load earlier messages/i }),
    ).toBeNull();
  });
});
