import mongoose from 'mongoose';
import { env } from './env.js';
import { assertLocalTestingDatabase } from './localTestingGuard.js';

let listenersAttached = false;

function attachConnectionLogging() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('disconnected', () => console.warn('[mongo] disconnected — driver will retry'));
  mongoose.connection.on('reconnected', () => console.log('[mongo] reconnected'));
}

export async function connectDatabase(uri = env.MONGODB_URI) {
  assertLocalTestingDatabase(uri);
  mongoose.set('strictQuery', true);
  attachConnectionLogging();

  await mongoose.connect(uri, {
    autoIndex: env.NODE_ENV !== 'production',
    serverSelectionTimeoutMS: 15000,
  });

  return mongoose.connection;
}

/**
 * Runs `task` with exponential backoff on transient network errors
 * (ECONNRESET, pool cleared, server selection timeouts). Non-network errors
 * such as bad credentials fail immediately.
 */
export async function withDbRetry(task, { attempts = 6, label = 'database' } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (err) {
      const transient =
        err?.name === 'MongoNetworkError' ||
        err?.name === 'MongoServerSelectionError' ||
        err?.name === 'MongoPoolClearedError' ||
        err?.name === 'MongoNetworkTimeoutError' ||
        err?.errorLabelSet?.has?.('ResetPool') ||
        err?.errorLabelSet?.has?.('PoolRequstedRetry');
      if (!transient || attempt >= attempts) throw err;
      const delay = Math.min(2000 * 2 ** (attempt - 1), 20000);
      console.warn(
        `[mongo] ${label} failed (${err.name}: ${err.message?.split('\n')[0]}). Retry ${attempt}/${attempts - 1} in ${delay / 1000}s…`
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}
