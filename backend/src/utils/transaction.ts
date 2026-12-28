import mongoose, { type ClientSession } from 'mongoose';

let supported: boolean | undefined;

/** Transactions need a replica set (MongoDB Atlas is one); a plain local `mongod` is not. */
async function transactionsSupported(): Promise<boolean> {
  if (supported === undefined) {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    supported = Boolean(hello.setName) || hello.msg === 'isdbgrid';
  }
  return supported;
}

/**
 * Runs `fn` inside a transaction: either every write in it is saved, or none is.
 * Pass the given `session` to every query inside `fn`.
 *
 * On a database without transactions, `fn` runs with `session = undefined`, and the
 * caller is responsible for undoing partial work if it fails.
 */
export async function runInTransaction<T>(fn: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
  if (!(await transactionsSupported())) return fn(undefined);

  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
