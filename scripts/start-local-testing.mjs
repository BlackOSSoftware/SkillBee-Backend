import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.SKILLBEE_ENV_FILE = '.env.local.testing';
process.env.SKILLBEE_LOCAL_TESTING = 'true';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const child = spawn(process.execPath, ['--watch', 'src/server.js'], {
  stdio: 'inherit',
  env: process.env,
  cwd: backendRoot,
});

child.on('exit', (code) => process.exit(code ?? 1));
