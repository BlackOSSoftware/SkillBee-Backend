import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { disconnectRedis } from '../config/redis.js';
import { env } from '../config/env.js';
import { assertLocalTestingDatabase } from '../config/localTestingGuard.js';
import { AppNotification } from '../models/AppNotification.js';
import { User } from '../models/User.js';
import { DeviceToken } from '../models/DeviceToken.js';

assertLocalTestingDatabase(env.MONGODB_URI);
await connectDatabase();

const users = await User.find({
  email: {
    $in: [
      'local.instructor.teams@skillbee.test',
      'local.student1.teams@skillbee.test',
      'local.student2.teams@skillbee.test',
    ],
  },
}).select('_id email').lean();

const notes = await AppNotification.find({
  recipientId: { $in: users.map((user) => user._id) },
  type: { $in: ['live_meeting_ready', 'live_meeting_reminder'] },
}).select('recipientId type deliveryStatus eventKey').lean();

const dupes = await AppNotification.aggregate([
  { $match: { eventKey: { $regex: '^live-meeting:6b2f5ab403b0e6dc208ab8f7:' } } },
  { $group: { _id: '$eventKey', n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } },
]);

const devices = await DeviceToken.countDocuments({
  userId: { $in: users.map((user) => user._id) },
});

console.log(
  JSON.stringify(
    {
      notificationCount: notes.length,
      delivery: notes.map((note) => ({ type: note.type, deliveryStatus: note.deliveryStatus })),
      duplicateEventKeys: dupes.length,
      deviceTokens: devices,
      firebaseConfigured: Boolean(env.FIREBASE_ENABLED),
    },
    null,
    2
  )
);

await disconnectDatabase();
await disconnectRedis();
process.exit(0);
