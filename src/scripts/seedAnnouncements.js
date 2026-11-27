import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { Announcement } from '../models/Announcement.js';
import { User } from '../models/User.js';

/**
 * Development-only seed for the public announcement bar.
 * Idempotent: skips announcements whose message already exists.
 */
if (env.NODE_ENV === 'production') {
  console.error('seedAnnouncements is development-only and refuses to run in production.');
  process.exit(1);
}

const ANNOUNCEMENTS = [
  'Welcome to SkillBee – Your Learning Journey Starts Here!',
  'Explore Our Latest Medical Writing Courses.',
  'New Live Learning Sessions Are Coming Soon.',
  'Upgrade Your Skills with Expert-Led Training.',
  'Discover Flexible Prerecorded Learning Programs.',
  'Student Registration Is Now Available.',
  'Connect with Experienced Instructors at SkillBee.',
  'Stay Updated with Upcoming Learning Opportunities.',
  'Explore Our Latest Course Offerings.',
  'Thank You for Being Part of the SkillBee Learning Community.',
];

async function main() {
  await connectDatabase(env.MONGODB_URI);

  const admin = await User.findOne({}).sort({ createdAt: 1 }).select('_id').lean();
  const actorId = admin?._id ?? null;

  let created = 0;
  let skipped = 0;

  for (const message of ANNOUNCEMENTS) {
    const exists = await Announcement.findOne({ message, deletedAt: null }).select('_id').lean();
    if (exists) {
      skipped += 1;
      continue;
    }
    await Announcement.create({
      message,
      isActive: true,
      createdBy: actorId,
      updatedBy: actorId,
    });
    created += 1;
  }

  const total = await Announcement.countDocuments({ deletedAt: null, isActive: true });
  console.log(`Announcements seeded: ${created} created, ${skipped} skipped, ${total} active total.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
