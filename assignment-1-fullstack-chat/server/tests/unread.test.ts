import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Message } from '../src/models/Message';
import { User } from '../src/models/User';
import { seedDatabase } from '../src/seed';
import {
  GET_CONVERSATIONS,
  GET_MESSAGES,
  MARK_READ,
  SEND_MESSAGE,
  createConversation,
  createTestServer,
  createUser,
  graphql,
  resetDatabase,
  type TestServer,
} from './helpers';

describe('unread counts and message history', () => {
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

  it('counts unread messages from other members only', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    const conversation = await createConversation([alice._id, bob._id]);

    await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'One from Bob',
        },
      },
      String(bob._id),
    );
    await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Two from Bob',
        },
      },
      String(bob._id),
    );
    await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Alice does not count her own message',
        },
      },
      String(alice._id),
    );

    const forAlice = await graphql(
      server,
      GET_CONVERSATIONS,
      {},
      String(alice._id),
    );
    expect(forAlice.data?.conversations[0].unreadCount).toBe(2);
    expect(forAlice.data?.conversations[0].lastMessage.content).toContain(
      'Alice does not count',
    );

    const forBob = await graphql(server, GET_CONVERSATIONS, {}, String(bob._id));
    expect(forBob.data?.conversations[0].unreadCount).toBe(1);
  });

  it('clears the unread count after marking a conversation read', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    const conversation = await createConversation([alice._id, bob._id]);

    await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: String(conversation._id),
          content: 'Unread message',
        },
      },
      String(bob._id),
    );

    const emitted: { room: string; event: string; payload: unknown }[] = [];
    const fakeIo = {
      to: vi.fn((room: string) => ({
        emit: (event: string, payload: unknown) => {
          emitted.push({ room, event, payload });
        },
      })),
    } as any;

    const marked = await graphql(
      server,
      MARK_READ,
      { conversationId: String(conversation._id) },
      String(alice._id),
      fakeIo,
    );
    expect(marked.errors).toBeUndefined();
    expect(emitted).toContainEqual({
      room: `user:${alice._id}`,
      event: 'conversation:read',
      payload: { conversationId: String(conversation._id) },
    });

    const after = await graphql(server, GET_CONVERSATIONS, {}, String(alice._id));
    expect(after.data?.conversations[0].unreadCount).toBe(0);
  });

  it('does not count deleted messages as unread', async () => {
    const alice = await createUser({ username: 'alice' });
    const bob = await createUser({ username: 'bob' });
    const conversation = await createConversation([alice._id, bob._id]);

    await Message.create({
      conversation: conversation._id,
      author: bob._id,
      content: 'Deleted before Alice read it',
      deletedAt: new Date(),
      createdAt: new Date(),
    });

    const result = await graphql(server, GET_CONVERSATIONS, {}, String(alice._id));
    expect(result.data?.conversations[0].unreadCount).toBe(0);
  });

  it('pages through message history with a before cursor', async () => {
    const alice = await createUser({ username: 'alice' });
    const conversation = await createConversation([alice._id]);
    const base = Date.now() - 60_000;

    for (let index = 0; index < 5; index += 1) {
      await Message.create({
        conversation: conversation._id,
        author: alice._id,
        content: `Message ${index + 1}`,
        createdAt: new Date(base + index * 1000),
      });
    }

    const latest = await graphql(
      server,
      GET_MESSAGES,
      { conversationId: String(conversation._id), limit: 2 },
      String(alice._id),
    );
    expect(latest.errors).toBeUndefined();
    expect(latest.data?.messages.map((message: any) => message.content)).toEqual([
      'Message 4',
      'Message 5',
    ]);

    const older = await graphql(
      server,
      GET_MESSAGES,
      {
        conversationId: String(conversation._id),
        limit: 2,
        before: latest.data?.messages[0].createdAt,
      },
      String(alice._id),
    );
    expect(older.data?.messages.map((message: any) => message.content)).toEqual([
      'Message 2',
      'Message 3',
    ]);
  });

  it('keeps deterministic seed IDs across resets and counts immediate post-seed messages as unread', async () => {
    await seedDatabase({ reset: true });
    const firstJenny = await User.findOne({ username: 'jenny' }).lean();
    const firstDevon = await User.findOne({ username: 'devon' }).lean();
    expect(firstJenny).not.toBeNull();
    expect(firstDevon).not.toBeNull();

    await seedDatabase({ reset: true });
    const secondJenny = await User.findOne({ username: 'jenny' }).lean();
    expect(String(secondJenny!._id)).toBe(String(firstJenny!._id));

    const forDevonBefore = await graphql(
      server,
      GET_CONVERSATIONS,
      {},
      String(firstDevon!._id),
    );
    const general = forDevonBefore.data?.conversations.find(
      (item: any) => item.name === 'General',
    );
    expect(general.unreadCount).toBe(0);

    await graphql(
      server,
      SEND_MESSAGE,
      {
        input: {
          conversationId: general.id,
          content: 'Immediate message right after seed',
        },
      },
      String(firstJenny!._id),
    );

    const forDevonAfter = await graphql(
      server,
      GET_CONVERSATIONS,
      {},
      String(firstDevon!._id),
    );
    const generalAfter = forDevonAfter.data?.conversations.find(
      (item: any) => item.id === general.id,
    );
    expect(generalAfter.unreadCount).toBe(1);
  });
});
