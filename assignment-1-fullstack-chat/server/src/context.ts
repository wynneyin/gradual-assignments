import type { Server } from 'socket.io';

export interface GraphQLContext {
  userId: string | null;
  io?: Server;
}
