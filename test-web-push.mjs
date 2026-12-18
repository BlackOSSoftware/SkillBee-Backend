import { getFirebaseMessaging } from './src/config/firebase.js';

const messaging = await getFirebaseMessaging();
if (!messaging) {
  console.log('firebase not ready');
  process.exit(1);
}

// Admin web token user
const userId = '6ae83cc3cafb48764f10db4e';
const { DeviceToken } = await import('./src/models/DeviceToken.js');
await (await import('mongoose')).default.connect(process.env.MONGODB_URI || (await import('./src/config/env.js')).env.MONGODB_URI);

const devices = await DeviceToken.find({ userId, isActive: true }).select('token platform').lean();
console.log('tokens for user:', devices.length);
for (const d of devices) {
  try {
    const res = await messaging.sendEachForMulticast({
      tokens: [d.token],
      notification: { title: 'SkillBee Test', body: 'Web push test message — ' + d.platform },
      data: { type: 'test', url: '/notifications' },
    });
    console.log(d.platform, '→', JSON.stringify({ success: res.successCount, failure: res.failureCount, errors: res.responses?.map(r => r.error?.code) }));
  } catch (e) {
    console.log(d.platform, 'ERR', e.message);
  }
}
process.exit(0);
