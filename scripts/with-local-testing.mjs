process.env.SKILLBEE_ENV_FILE = '.env.local.testing';
process.env.SKILLBEE_LOCAL_TESTING = 'true';

const target = process.argv[2];
if (!target) {
  console.error('Usage: node scripts/with-local-testing.mjs <script>');
  process.exit(1);
}

const { pathToFileURL } = await import('node:url');
const path = await import('node:path');
const resolved = path.resolve(process.cwd(), target);
await import(pathToFileURL(resolved).href);
