import { GraphQLError } from 'graphql';
import { Types } from 'mongoose';
import { signToken } from '../auth';
import type { GraphQLContext } from '../context';
import { extractMentionedUserIds } from '../mentions';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { ReadState } from '../models/ReadState';
import { User } from '../models/User';
import {
  publicConversation,
  publicMessage,
  publicUser,
} from '../serializers';

const MAX_MESSAGE_LENGTH = 4000;

function badInput(message: string) {
  return new GraphQLError(message, {
    extensions: { code: 'BAD_USER_INPUT' },
  });
}

function unauthenticated() {
  return new GraphQLError('You must be signed in to do that.', {
    extensions: { code: 'UNAUTHENTICATED' },
  });
}

function notFound(message: string) {
  return new GraphQLError(message, { extensions: { code: 'NOT_FOUND' } });
}

function forbidden(message: string) {
  return new GraphQLError(message, { extensions: { code: 'FORBIDDEN' } });
}

function requireAuthId(context: GraphQLContext): string {
  if (!context.userId || !Types.ObjectId.isValid(context.userId)) {
    throw unauthenticated();
  }
  return context.userId;
}

async function requireAuth(context: GraphQLContext): Promise<string> {
  const userId = requireAuthId(context);
  const exists = await User.exists({ _id: new Types.ObjectId(userId) });
  if (!exists) throw unauthenticated();
  return userId;
}

function objectId(raw: string, label = 'id'): Types.ObjectId {
  if (!Types.ObjectId.isValid(raw)) {
    throw badInput(`Invalid ${label}.`);
  }
  return new Types.ObjectId(raw);
}

async function requireMembership(
  conversationId: string,
  userId: string,
): Promise<any> {
  const conversation = await Conversation.findById(
    objectId(conversationId, 'conversation id'),
  );
  if (!conversation) throw notFound('Conversation not found.');

  const isMember = conversation.members.some(
    (member) => String(member) === userId,
  );
  if (!isMember) {
    throw forbidden('You are not a member of this conversation.');
  }

  return conversation;
}

function withMessageRelations(query: any): any {
  return query
    .populate('author')
    .populate({ path: 'replyTo', populate: { path: 'author' } })
    .populate('mentions');
}

async function unreadCounts(
  userId: string,
  conversationIds: Types.ObjectId[],
): Promise<Map<string, number>> {
  if (conversationIds.length === 0) return new Map();

  const uid = new Types.ObjectId(userId);
  const rows = await Message.aggregate([
    {
      $match: {
        conversation: { $in: conversationIds },
        author: { $ne: uid },
        deletedAt: null,
      },
    },
    {
      $lookup: {
        from: 'readstates',
        let: { conversationId: '$conversation' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$conversation', '$$conversationId'] },
                  { $eq: ['$user', uid] },
                ],
              },
            },
          },
        ],
        as: 'readState',
      },
    },
    {
      $addFields: {
        lastReadAt: {
          $ifNull: [{ $arrayElemAt: ['$readState.lastReadAt', 0] }, new Date(0)],
        },
      },
    },
    { $match: { $expr: { $gt: ['$createdAt', '$lastReadAt'] } } },
    { $group: { _id: '$conversation', count: { $sum: 1 } } },
  ]);

  return new Map(
    rows.map((row) => [String(row._id), Number(row.count ?? 0)]),
  );
}

export const resolvers = {
  Query: {
    demoUsers: async () => {
      const users = await User.find().sort({ name: 1 }).lean();
      return users.map(publicUser);
    },

    me: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      const userId = requireAuthId(context);
      const user = await User.findById(userId).lean();
      if (!user) throw unauthenticated();
      return publicUser(user);
    },

    users: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      await requireAuth(context);
      const users = await User.find().sort({ name: 1 }).lean();
      return users.map(publicUser);
    },

    conversations: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const userId = await requireAuth(context);
      const conversations = await Conversation.find({
        members: new Types.ObjectId(userId),
      })
        .sort({ updatedAt: -1 })
        .populate('members')
        .lean();

      const unread = await unreadCounts(
        userId,
        conversations.map((conversation) => conversation._id),
      );

      const lastMessages = await Promise.all(
        conversations.map((conversation) =>
          withMessageRelations(
            Message.findOne({ conversation: conversation._id }).sort({
              createdAt: -1,
              _id: -1,
            }),
          ).lean(),
        ),
      );

      return conversations.map((conversation, index) =>
        publicConversation(
          conversation,
          lastMessages[index] ? publicMessage(lastMessages[index]) : null,
          unread.get(String(conversation._id)) ?? 0,
          userId,
        ),
      );
    },

    messages: async (
      _parent: unknown,
      args: { conversationId: string; before?: string; limit?: number },
      context: GraphQLContext,
    ) => {
      const userId = await requireAuth(context);
      const conversation = await requireMembership(args.conversationId, userId);

      const limit = Math.min(Math.max(args.limit ?? 30, 1), 100);
      const filter: Record<string, unknown> = {
        conversation: conversation._id,
      };

      if (args.before) {
        const before = new Date(args.before);
        if (Number.isNaN(before.getTime())) {
          throw badInput('`before` must be an ISO date string.');
        }
        filter.createdAt = { $lt: before };
      }

      const messages = await withMessageRelations(
        Message.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(limit),
      ).lean();

      return messages.reverse().map(publicMessage);
    },
  },

  Mutation: {
    login: async (_parent: unknown, args: { userId: string }) => {
      const user = await User.findById(objectId(args.userId, 'user id')).lean();
      if (!user) throw notFound('User not found.');
      return { token: signToken(String(user._id)), user: publicUser(user) };
    },

    sendMessage: async (
      _parent: unknown,
      args: {
        input: { conversationId: string; content: string; replyToId?: string };
      },
      context: GraphQLContext,
    ) => {
      const userId = await requireAuth(context);
      const content = args.input.content?.trim();

      if (!content) throw badInput('Message cannot be empty.');
      if (content.length > MAX_MESSAGE_LENGTH) {
        throw badInput(
          `Message cannot be longer than ${MAX_MESSAGE_LENGTH} characters.`,
        );
      }

      const conversation = await requireMembership(
        args.input.conversationId,
        userId,
      );

      let replyTo: Types.ObjectId | null = null;
      if (args.input.replyToId) {
        const quoted = await Message.findById(
          objectId(args.input.replyToId, 'replyTo id'),
        ).lean();
        if (!quoted) throw notFound('The quoted message was not found.');
        if (String(quoted.conversation) !== String(conversation._id)) {
          throw badInput(
            'You can only quote a message from the same conversation.',
          );
        }
        replyTo = quoted._id;
      }

      const memberDocs = await User.find({
        _id: { $in: conversation.members },
      }).lean();
      const mentions = extractMentionedUserIds(content, memberDocs).map(
        (id) => new Types.ObjectId(id),
      );

      const message = await Message.create({
        conversation: conversation._id,
        author: new Types.ObjectId(userId),
        content,
        replyTo,
        mentions,
        createdAt: new Date(),
      });

      await Conversation.updateOne(
        { _id: conversation._id },
        { $set: { updatedAt: message.createdAt } },
      );

      await message.populate([
        { path: 'author' },
        { path: 'replyTo', populate: { path: 'author' } },
        { path: 'mentions' },
      ]);

      const payload = publicMessage(message.toObject());

      if (context.io) {
        context.io
          .to(`conversation:${conversation._id}`)
          .emit('message:new', payload);
        for (const memberId of conversation.members) {
          context.io
            .to(`user:${memberId}`)
            .emit('conversation:activity', {
              conversationId: String(conversation._id),
              message: payload,
            });
        }
      }

      return payload;
    },

    markConversationRead: async (
      _parent: unknown,
      args: { conversationId: string },
      context: GraphQLContext,
    ) => {
      const userId = await requireAuth(context);
      const conversation = await requireMembership(
        args.conversationId,
        userId,
      );

      await ReadState.findOneAndUpdate(
        {
          user: new Types.ObjectId(userId),
          conversation: conversation._id,
        },
        { $set: { lastReadAt: new Date() } },
        { upsert: true },
      );

      if (context.io) {
        context.io.to(`user:${userId}`).emit('conversation:read', {
          conversationId: String(conversation._id),
        });
      }

      return 0;
    },

    deleteMessage: async (
      _parent: unknown,
      args: { id: string },
      context: GraphQLContext,
    ) => {
      const userId = await requireAuth(context);
      const message = await Message.findById(objectId(args.id, 'message id'));
      if (!message) throw notFound('Message not found.');
      if (String(message.author) !== userId) {
        throw forbidden('You can only delete your own messages.');
      }

      const alreadyDeleted = Boolean(message.deletedAt);
      if (!alreadyDeleted) {
        message.deletedAt = new Date();
        await message.save();
      }

      if (context.io && !alreadyDeleted) {
        const deletedPayload = {
          id: String(message._id),
          conversationId: String(message.conversation),
          authorId: String(message.author),
        };
        context.io
          .to(`conversation:${message.conversation}`)
          .emit('message:deleted', deletedPayload);
        const conversation = await Conversation.findById(message.conversation)
          .select('members')
          .lean();
        for (const memberId of conversation?.members ?? []) {
          context.io
            .to(`user:${memberId}`)
            .emit('message:deleted', deletedPayload);
        }
      }

      return true;
    },
  },
};
