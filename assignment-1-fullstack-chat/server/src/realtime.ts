import type { Server } from 'socket.io';
import { Types } from 'mongoose';
import { verifyToken } from './auth';
import { Conversation } from './models/Conversation';
import { User } from './models/User';

interface SocketData {
  userId: string;
}

/**
 * Authenticates Socket.IO connections with the same JWT used by GraphQL and
 * puts every socket in its personal room so conversation activity can reach
 * users who have not opened that conversation yet.
 */
export function registerRealtime(io: Server): void {
  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        (socket.handshake.query?.token as string | undefined);
      const userId = verifyToken(token);
      if (!userId || !Types.ObjectId.isValid(userId)) {
        next(new Error('Unauthorized'));
        return;
      }
      const exists = await User.exists({ _id: new Types.ObjectId(userId) });
      if (!exists) {
        next(new Error('Unauthorized'));
        return;
      }
      (socket.data as SocketData).userId = userId;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data as SocketData;
    socket.join(`user:${userId}`);

    socket.on(
      'conversation:join',
      async (
        payload: { conversationId?: string },
        ack?: (response: { ok: boolean; error?: string }) => void,
      ) => {
        try {
          const conversationId = payload?.conversationId;
          if (!conversationId || !Types.ObjectId.isValid(conversationId)) {
            throw new Error('Invalid conversation id.');
          }

          const conversation = await Conversation.findById(conversationId)
            .select('members')
            .lean();
          if (!conversation) throw new Error('Conversation not found.');
          if (!conversation.members.some((id) => String(id) === userId)) {
            throw new Error('You are not a member of this conversation.');
          }

          await socket.join(`conversation:${conversationId}`);
          ack?.({ ok: true });
        } catch (error) {
          ack?.({ ok: false, error: (error as Error).message });
        }
      },
    );

    socket.on(
      'conversation:leave',
      (payload: { conversationId?: string }) => {
        if (payload?.conversationId) {
          socket.leave(`conversation:${payload.conversationId}`);
        }
      },
    );

    socket.on(
      'conversation:typing',
      (payload: { conversationId?: string }) => {
        const conversationId = payload?.conversationId;
        if (!conversationId) return;
        const room = `conversation:${conversationId}`;
        if (!socket.rooms.has(room)) return;
        socket.to(room).emit('conversation:typing', { conversationId, userId });
      },
    );
  });
}
