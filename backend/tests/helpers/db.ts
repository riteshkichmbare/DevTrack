import { afterAll, beforeAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

/**
 * Gives a test file its own empty database.
 *
 * By default it starts an in-memory MongoDB **replica set**, so transactions work like on Atlas.
 * Set MONGODB_TEST_URI to use an existing MongoDB instead (each test file gets its own database,
 * named after `name`, which is dropped afterwards, so never point it at real data).
 */
export function useTestDatabase(name: string) {
  let replSet: MongoMemoryReplSet | undefined;

  beforeAll(async () => {
    const externalUri = process.env.MONGODB_TEST_URI;
    if (externalUri) {
      await mongoose.connect(externalUri, { dbName: `devtrack_test_${name}` });
    } else {
      replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: 'wiredTiger' },
        instanceOpts: [{ launchTimeout: 60_000 }], // the default 10s is too short on slow disks
      });
      await mongoose.connect(replSet.getUri());
    }
    // Build unique indexes now, so duplicate checks work from the first test.
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  }, 120_000);

  afterAll(async () => {
    if (process.env.MONGODB_TEST_URI) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await replSet?.stop();
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
  });
}
