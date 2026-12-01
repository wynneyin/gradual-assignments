import { MongoMemoryServer } from 'mongodb-memory-server';

async function main() {
  const mongo = await MongoMemoryServer.create({
    instance: { port: 27017, dbName: 'gradual_chat' },
  });

  console.log('');
  console.log('  MongoDB (in-memory) is running');
  console.log(`  ${mongo.getUri('gradual_chat')}`);
  console.log('  Press Ctrl+C to stop.');
  console.log('');

  const shutdown = async () => {
    await mongo.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
