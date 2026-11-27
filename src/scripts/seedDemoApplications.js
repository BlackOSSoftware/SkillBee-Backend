/**
 * Seed DEMO course applications (live session + prerecorded) for testing
 * the Enquiries → Applications UI. Idempotent-ish: skips emails that
 * already have an application for the same course.
 *
 * Usage: node src/scripts/seedDemoApplications.js
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Course } from '../models/Course.js';
import { LiveCourseApplication } from '../models/LiveCourseApplication.js';
import { OrderCounter } from '../models/OrderCounter.js';

const DEMO_PEOPLE = [
  { name: 'Aarav Sharma', email: 'aarav.sharma.demo@example.com', whatsapp: '+91 98765 43210', company: 'Cipla Ltd', city: 'Mumbai', referral: 'LinkedIn', comment: 'Interested in the live batch timings and certification details.' },
  { name: 'Priya Nair', email: 'priya.nair.demo@example.com', whatsapp: '+91 99887 76655', company: 'Sun Pharma', city: 'Pune', referral: 'Website', comment: '' },
  { name: 'Rahul Verma', email: 'rahul.verma.demo@example.com', whatsapp: '+91 90000 11223', company: 'Dr. Reddy\'s', city: 'Hyderabad', referral: 'Google Search', comment: 'Please share the syllabus before I apply.' },
  { name: 'Sneha Iyer', email: 'sneha.iyer.demo@example.com', whatsapp: '+91 98888 44556', company: 'Lupin', city: 'Ahmedabad', referral: 'Referral', comment: 'Referred by a colleague who completed the course.' },
  { name: 'Vikram Singh', email: 'vikram.singh.demo@example.com', whatsapp: '+91 97777 88990', company: '', city: 'Jaipur', referral: 'YouTube', comment: '' },
  { name: 'Ananya Gupta', email: 'ananya.gupta.demo@example.com', whatsapp: '+91 96666 22334', company: 'Torrent Pharma', city: 'Bangalore', referral: 'Friend / Colleague', comment: 'Want to know if weekend batches are available.' },
  { name: 'Karan Mehta', email: 'karan.mehta.demo@example.com', whatsapp: '+91 95555 66778', company: 'Zydus', city: 'Ahmedabad', referral: 'Advertisement', comment: '' },
  { name: 'Divya Reddy', email: 'divya.reddy.demo@example.com', whatsapp: '+91 94444 33221', company: 'Aurobindo', city: 'Visakhapatnam', referral: 'Existing Student / Alumni', comment: 'Alumni discount query.' },
];

const STATUSES = ['PENDING', 'UNDER_REVIEW', 'CONTACTED', 'APPROVED', 'REJECTED'];
const INTERESTS = [
  'Medical writing Course',
  'Computerized System Validation Course',
  'Pharmacovigilance Diploma & Certification Courses',
  'Clinical Data Management Diploma & Certification Courses',
  'Drug Regulatory Affairs Certification',
];

async function allocateRef(year) {
  const key = `LCA:${year}`;
  const counter = await OrderCounter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return `LCA-${year}-${String(counter.seq).padStart(6, '0')}`;
}

async function pickCourses() {
  const live = await Course.find({
    deletedAt: null,
    status: 'published',
    $or: [{ courseType: 'LIVE_SESSION' }, { effectiveCourseType: 'LIVE_SESSION' }],
  }).limit(2).lean();
  const candidates = await Course.find({
    deletedAt: null,
    status: 'published',
    courseType: { $ne: 'LIVE_SESSION' },
  }).limit(20).lean();
  const prerecorded = candidates
    .filter((c) => {
      const effective = c.courseType || (c.pricing?.type === 'free' ? 'FREE' : 'PRE_RECORDED');
      return ['PRE_RECORDED', 'FREE'].includes(effective);
    })
    .slice(0, 3);
  return { live, prerecorded };
}

async function main() {
  await connectDatabase();
  const { live, prerecorded } = await pickCourses();
  if (!live.length && !prerecorded.length) {
    console.log('No published courses found — seed courses first.');
    await disconnectDatabase();
    return;
  }
  console.log(`Live courses: ${live.map((c) => c.title).join(' | ') || 'none'}`);
  console.log(`Prerecorded courses: ${prerecorded.map((c) => c.title).join(' | ') || 'none'}`);

  const year = new Date().getUTCFullYear();
  let created = 0;
  let skipped = 0;

  async function createOne(person, course, applicationType, status, daysAgo) {
    const email = person.email.toLowerCase();
    const exists = await LiveCourseApplication.findOne({
      email,
      liveCourse: course._id,
      deletedAt: null,
    });
    if (exists) {
      skipped++;
      return;
    }
    const createdAt = new Date(Date.now() - daysAgo * 86400000);
    await LiveCourseApplication.create({
      applicationReference: await allocateRef(year),
      applicationType,
      name: person.name,
      email,
      whatsappNumber: person.whatsapp,
      currentCompany: person.company,
      currentCity: person.city,
      courseInterested: INTERESTS[(created + skipped) % INTERESTS.length],
      liveCourse: course._id,
      referralSource: person.referral,
      comment: person.comment,
      status,
      createdAt,
      updatedAt: createdAt,
    });
    created++;
  }

  // Live session applications — spread across statuses.
  for (let i = 0; i < DEMO_PEOPLE.length; i++) {
    const course = live[i % Math.max(live.length, 1)];
    if (!course) break;
    await createOne(DEMO_PEOPLE[i], course, 'LIVE_SESSION', STATUSES[i % STATUSES.length], i + 1);
  }

  // Prerecorded applications — subset of people, different courses.
  for (let i = 0; i < Math.min(5, DEMO_PEOPLE.length); i++) {
    const course = prerecorded[i % Math.max(prerecorded.length, 1)];
    if (!course) break;
    const person = { ...DEMO_PEOPLE[(i + 3) % DEMO_PEOPLE.length], email: `prerecorded.${DEMO_PEOPLE[(i + 3) % DEMO_PEOPLE.length].email.split('@')[0]}@example.com` };
    await createOne(person, course, 'PRERECORDED', STATUSES[(i + 1) % STATUSES.length], i + 2);
  }

  console.log(`Done — created: ${created}, skipped (duplicates): ${skipped}`);
  await disconnectDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
