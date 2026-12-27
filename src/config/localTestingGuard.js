const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const LOCAL_DATABASE = 'skillbee_local_testing';

function fail(message) {
  console.error(`[local-testing] ${message}`);
  process.exit(1);
}

function parseMongoTarget(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    fail('MongoDB URI could not be parsed. Refusing to connect.');
  }

  const host = parsed.hostname;
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] || '');
  return { host, database };
}

/**
 * Local testing must never fall back to a remote database.
 * Existing npm run dev behavior is unchanged unless SKILLBEE_LOCAL_TESTING=true.
 */
export function assertLocalTestingDatabase(uri) {
  if (process.env.SKILLBEE_LOCAL_TESTING !== 'true') return;

  const nodeEnv = process.env.NODE_ENV || '';
  if (nodeEnv !== 'development' && nodeEnv !== 'test') {
    fail('NODE_ENV must be development or test for local testing.');
  }

  const { host, database } = parseMongoTarget(uri);
  if (!LOCAL_HOSTS.has(host)) {
    fail('Database host must be 127.0.0.1 or localhost.');
  }
  if (database !== LOCAL_DATABASE) {
    fail('Database name must be skillbee_local_testing.');
  }

  console.log(
    `[local-testing] env=${nodeEnv} host=${host} database=${database} isolation=local`
  );
}
