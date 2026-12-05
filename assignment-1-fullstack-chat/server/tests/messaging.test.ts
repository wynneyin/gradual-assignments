import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import { verifyToken } from '../src/auth';
import {
  GET_CONVERSATIONS,
  LOGIN,
  ME,
  SEND_MESSAGE,
  DELETE_MESSAGE,
  createConversation,
  createTestServer,
  createUser,
  graphql,
  resetDatabase,
  type TestServer,
} from './helpers';

const DEMO_USERS = /* GraphQL */ `
  query DemoUsers {
    demoUsers {
      id
      username
    }
  }
`;

describe('messaging API', () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await createTestServer();
  });

  afterAll(async () => {
    await server.stop();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  it('exposes demo users without authentication', async () => {
    await createUser({ username: 'alice' });

    const result = await graphql(server, DEMO_USERS);

    expect(result.errors).toBeUndefined();
    expect(result.data?.demoUsers).toHaveLength(1);
    expect(result.data?.demoUsers[0].username).toBe('alice');
  });

  it('requires authentication for me', async () => {
    const result = await graphql(server, ME);

    expect(result.data).toBeNull();
    expect(result.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
  });

  it('logs in and issues a verifiable JWT', async () => {
    const alice = await createUser({ username: 'alice' });

    const result = await graphql(server, LOGIN, { userId: String(alice._id) });

    expect(result.errors).toBeUndefined();
    expect(result.data?.login.user.username).toBe('alice');
    expect(verifyToken(result.data?.login.token)).toBe(String(alice._id));

    const me = await graphql(server, ME, {}, String(alice._id));
    expect(me.data?.me.username).toBe('alice');
  });

  it('sends a message with mentions and stores quote replies', async () => {
    const alice = await createUser({ username: 'alice', name: 'Alice' });
    const bob = await createUser({ username: 'bob', name: 'Bob' });
    const conversation = await createConversation([alice._id, bob._id]);

    const first = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Hi @bob — **welcome** to the community!',
        },
      },
      String(alice._id),
    );

    expect(first.errors).toBeUndefined();
    expect(first.data?.sendMessage.content).toContain('@bob');
    expect(first.data?.sendMessage.mentions).toEqual([
      { id: String(bob._id), username: 'bob' },
    ]);

    const reply = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Thanks Alice!',
          replyToId: first.data?.sendMessage.id,
        },
      },
      String(bob._id),
    );

    expect(reply.errors).toBeUndefined();
    expect(reply.data?.sendMessage.replyTo.content).toContain('Hi @bob');
    expect(reply.data?.sendMessage.replyTo.author.id).toBe(String(alice._id));
  });

  it('rejects messages from non-members', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    const charlie = await createUser({ username: 'charlie' });
    const conversation = await createConversation([alice._id, bob._id]);

    const result = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Let me in!',
        },
      },
      String(charlie._id),
    );

    expect(result.errors?.[0].extensions?.code).toBe('FORBIDDEN');
  });

  it('rejects empty messages', async () => {
    const alice = await createUser({ username: 'alice' });
    const conversation = await createConversation([alice._id]);

    const result = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: '   ',
        },
      },
      String(alice._id),
    );

    expect(result.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
  });

  it('only resolves mentions for conversation members', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    await createUser({ username: 'outsider' });
    const conversation = await createConversation([alice._id, bob._id]);

    const result = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Hi @outsider and @bob',
        },
      },
      String(alice._id),
    );

    expect(result.errors).toBeUndefined();
    expect(result.data?.sendMessage.mentions).toEqual([
      { id: String(bob._id), username: 'bob' },
    ]);
  });

  it('only lets authors delete their own messages', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    const conversation = await createConversation([alice._id, bob._id]);

    const sent = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'This one will be deleted.',
        },
      },
      String(alice._id),
    );
    const messageId = sent.data?.sendMessage.id as string;

    const forbidden = await graphql(
      server,
      DELETE_MESSAGE,
      { id: messageId },
      String(bob._id),
    );
    expect(forbidden.errors?.[0].extensions?.code).toBe('FORBIDDEN');

    const deleted = await graphql(
      server,
      DELETE_MESSAGE,
      { id: messageId },
      String(alice._id),
    );
    expect(deleted.errors).toBeUndefined();
    expect(deleted.data?.deleteMessage).toBe(true);
  });

  it('rejects stale user tokens on conversations with UNAUTHENTICATED', async () => {
    const missingUserId = String(new Types.ObjectId());

    const result = await graphql(server, GET_CONVERSATIONS, {}, missingUserId);

    expect(result.data).toBeNull();
    expect(result.errors?.[0].extensions?.code).toBe('UNAUTHENTICATED');
  });

  it('broadcasts message deletion to conversation and member personal rooms', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    const conversation = await createConversation([alice._id, bob._id]);

    const sent = await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Oops, retracting this.',
        },
      },
      String(alice._id),
    );
    const messageId = sent.data?.sendMessage.id as string;

    const emitted: { room: string; event: string; payload: unknown }[] = [];
    const fakeIo = {
      to: vi.fn((room: string) => ({
        emit: (event: string, payload: unknown) => {
          emitted.push({ room, event, payload });
        },
      })),
    } as any;

    const deleted = await graphql(
      server,
      DELETE_MESSAGE,
      { id: messageId },
      String(alice._id),
      fakeIo,
    );

    expect(deleted.errors).toBeUndefined();
    expect(emitted.map((item) => item.room)).toEqual(
      expect.arrayContaining([
        `conversation:${conversation._id}`,
        `user:${alice._id}`,
        `user:${bob._id}`,
      ]),
    );
    expect(
      emitted.find((item) => item.room === `user:${bob._id}`)?.payload,
    ).toEqual(
      expect.objectContaining({
        id: messageId,
        conversationId: String(conversation._id),
        authorId: String(alice._id),
      }),
    );
  });
});
