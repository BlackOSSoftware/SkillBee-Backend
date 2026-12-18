import mongoose from 'mongoose';
import { env } from './src/config/env.js';

await mongoose.connect(env.MONGODB_URI);
const db = mongoose.connection.db;

const users = await db.collection('users')
  .find({ email: /blackos/i })
  .project({ email: 1, firstName: 1, lastName: 1, status: 1 })
  .toArray();
console.log('--- matching users ---');
for (const u of users) console.log(JSON.stringify(u));

const tokens = await db.collection('devicetokens').find({ isActive: true }).toArray();
console.log('--- all active tokens ---');
for (const t of tokens) {
  const u = await db.collection('users').findOne({ _id: t.userId }, { projection: { email: 1 } });
  console.log(JSON.stringify({ userId: t.userId, email: u?.email, platform: t.platform, deviceName: t.deviceName, lastUsedAt: t.lastUsedAt }));
}
await mongoose.disconnect();
process.exit(0);
