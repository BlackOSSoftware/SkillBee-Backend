import mongoose from 'mongoose';
import { env } from './src/config/env.js';
import { getFirebaseMessaging } from './src/config/firebase.js';

await mongoose.connect(env.MONGODB_URI);
const db = mongoose.connection.db;

// active student account (blackossoftware@gmail.com — there is an inactive duplicate)
const studentId = new mongoose.Types.ObjectId('6b1525d7ce67098da7a09fd2');

const tokens = await db.collection('devicetokens')
  .find({ userId: studentId, isActive: true })
  .project({ token: 1, platform: 1 })
  .toArray();
console.log('student tokens:', tokens.map(t => t.platform));

const messaging = await getFirebaseMessaging();
for (const d of tokens) {
  const res = await messaging.sendEachForMulticast({
    tokens: [d.token],
    notification: { title: 'SkillBee Test', body: `Direct push test → ${d.platform}` },
    data: { type: 'test', url: '/notifications' },
  });
  console.log(d.platform, '→', JSON.stringify({ success: res.successCount, failure: res.failureCount, errors: res.responses?.map(r => r.error?.code || r.error?.message) }));
}
await mongoose.disconnect();
process.exit(0);
