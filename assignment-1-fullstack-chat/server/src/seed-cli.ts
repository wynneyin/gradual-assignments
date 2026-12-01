import { connectDb, disconnectDb } from './db';
import { env } from './env';
import { seedDatabase } from './seed';

async function main() {
  await connectDb(env.mongoUri);
  const result = await seedDatabase({ reset: true });
  console.log(
    `Seeded ${result.users} users, ${result.conversations} conversations, ${result.messages} messages.`,
  );
  await disconnectDb();
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
