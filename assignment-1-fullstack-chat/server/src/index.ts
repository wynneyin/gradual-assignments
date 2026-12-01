import { createServer } from 'http';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import cors from 'cors';
import express from 'express';
import { Server as SocketServer } from 'socket.io';
import { userIdFromAuthorization } from './auth';
import { connectDb, disconnectDb } from './db';
import { env } from './env';
import { resolvers } from './graphql/resolvers';
import { typeDefs } from './graphql/schema';
import { registerRealtime } from './realtime';
import { ensureSeeded } from './seed';

async function main() {
  await connectDb(env.mongoUri);

  const seeded = await ensureSeeded();
  if (seeded) {
    console.log('Seeded the demo workspace (users, channels, messages).');
  }

  const app = express();
  const httpServer = createServer(app);
  const io = new SocketServer(httpServer, {
    cors: { origin: env.clientOrigins, credentials: true },
  });
  registerRealtime(io);

  const apollo = new ApolloServer({ typeDefs, resolvers });
  await apollo.start();

  app.get('/health', (_request, response) => {
    response.json({ ok: true, service: 'gradual-chat-api' });
  });

  app.use(
    '/graphql',
    cors({ origin: env.clientOrigins, credentials: true }),
    express.json({ limit: '1mb' }),
    expressMiddleware(apollo, {
      context: async ({ req }) => ({
        userId: userIdFromAuthorization(req.headers.authorization),
        io,
      }),
    }),
  );

  httpServer.listen(env.port, () => {
    console.log(`GraphQL API ready at http://localhost:${env.port}/graphql`);
    console.log(`Socket.IO ready on the same port.`);
  });

  const shutdown = async () => {
    await apollo.stop().catch(() => undefined);
    io.close();
    httpServer.close();
    await disconnectDb().catch(() => undefined);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(async (error) => {
  console.error('Failed to start the API:', error);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
