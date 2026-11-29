import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';

await connectDatabase();
const oid = '6b09899f7f0d5160e8eb36bf';
const sid = '6aef35821e1f41de07d01e8c';
const cid = '6ae84b6ed5efecafccc5f044';

const all = await CourseEnrollment.find({ orderId: oid }).lean();
console.log('enrollments with orderId=000032:', all.length);
for (const e of all) console.log(' ', e.courseId?.toString(), e.status, e.source, e.enrolledAt);

const dup = await CourseEnrollment.aggregate([
  { $match: { studentId: sid, courseId: cid } },
  { $group: { _id: null, n: { $sum: 1 }, ids: { $push: '$_id' }, sources: { $push: '$source' }, statuses: { $push: '$status' }, orderIds: { $push: '$orderId' } } },
]);
console.log('student+course groups:', JSON.stringify(dup, null, 1));
await disconnectDatabase();
process.exit(0);
