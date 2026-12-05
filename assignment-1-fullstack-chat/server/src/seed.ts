import { createHash } from 'crypto';
import { Types } from 'mongoose';
import { extractMentionedUserIds } from './mentions';
import { Conversation } from './models/Conversation';
import { Message } from './models/Message';
import { ReadState } from './models/ReadState';
import { User } from './models/User';
import { seedConversations, seedUsers } from './seed-data';

export interface SeedOptions {
  reset?: boolean;
}

function seedObjectId(key: string): Types.ObjectId {
  const hex = createHash('sha1').update(`gradual:${key}`).digest('hex').slice(0, 24);
  return new Types.ObjectId(hex);
}

/**
 * Seeds the demo workspace: twelve people, five channels, three DMs and a
 * read-state layout that produces the unread badges from the design (25 total
 * unread messages for Jenny).
 */
export async function seedDatabase({ reset = false }: SeedOptions = {}) {
  if (reset) {
    await Promise.all([
      User.deleteMany({}),
      Conversation.deleteMany({}),
      Message.deleteMany({}),
      ReadState.deleteMany({}),
    ]);
  }

  const users = await User.insertMany(
    seedUsers.map((user) => ({
      ...user,
      _id: seedObjectId(`user:${user.username}`),
    })),
  );
  const byUsername = new Map(users.map((user) => [user.username, user]));
  const jennyId = String(byUsername.get('jenny')!._id);
  const now = Date.now();

  const seeded: {
    conversation: any;
    messages: any[];
    unreadForJenny: number;
  }[] = [];

  for (const definition of seedConversations) {
    const members = definition.members
      .map((username) => byUsername.get(username))
      .filter((user): user is NonNullable<typeof user> => Boolean(user));

    const conversation = await Conversation.create({
      _id: seedObjectId(`conversation:${definition.key}`),
      kind: definition.kind,
      name: definition.name,
      members: members.map((user) => user._id),
      createdAt: new Date(now - 24 * 60 * 60 * 1000),
      updatedAt: new Date(now),
    });

    const messages: any[] = [];
    for (const [messageIndex, message] of definition.messages.entries()) {
      const author = byUsername.get(message.author);
      if (!author) continue;

      const createdAt = new Date(now - message.minutesAgo * 60_000);
      const quoted =
        message.quoteIndex !== undefined
          ? messages[message.quoteIndex]
          : undefined;

      const created = await Message.create({
        _id: seedObjectId(`message:${definition.key}:${messageIndex}`),
        conversation: conversation._id,
        author: author._id,
        content: message.content,
        replyTo: quoted?._id ?? null,
        mentions: extractMentionedUserIds(message.content, members).map(
          (id) => new Types.ObjectId(id),
        ),
        createdAt,
      });
      messages.push(created);
    }

    const lastMessage = messages[messages.length - 1];
    if (lastMessage) {
      conversation.updatedAt = lastMessage.createdAt;
      await conversation.save();
    }

    seeded.push({
      conversation,
      messages,
      unreadForJenny: definition.unreadForJenny,
    });
  }

  for (const { conversation, messages, unreadForJenny } of seeded) {
    for (const memberId of conversation.members) {
      const userId = String(memberId);
      const others = messages.filter(
        (message) => String(message.author) !== userId,
      );

      let lastReadAt: Date;
      if (userId === jennyId && unreadForJenny > 0) {
        const count = Math.min(unreadForJenny, others.length);
        const boundary = others[others.length - count];
        lastReadAt = new Date(new Date(boundary.createdAt).getTime() - 1);
      } else {
        lastReadAt = new Date(now);
      }

      await ReadState.create({
        user: memberId,
        conversation: conversation._id,
        lastReadAt,
      });
    }
  }

  return {
    users: users.length,
    conversations: seeded.length,
    messages: seeded.reduce((total, item) => total + item.messages.length, 0),
  };
}

export async function ensureSeeded(): Promise<boolean> {
  const existingUsers = await User.estimatedDocumentCount();
  if (existingUsers > 0) return false;
  await seedDatabase();
  return true;
}
