import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import {
  clearCollections,
  createTestApp,
  promoteToRole,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/setup.js';
import { ROLE_SLUGS } from '../src/config/security.js';
import { AppNotification } from '../src/models/AppNotification.js';
import { ContactEnquiry } from '../src/models/ContactEnquiry.js';
import { LiveCourseApplication } from '../src/models/LiveCourseApplication.js';
import mongoose from 'mongoose';
import {
  processDueApplicationFollowUps,
  processDueEnquiryFollowUps,
} from '../src/modules/contact/services/followUp.service.js';

const API = '/api/v1';

async function register(app, email) {
  const res = await request(app).post(`${API}/auth/register`).send({
    firstName: 'Enq',
    lastName: 'Tester',
    email,
    password: 'Secret123',
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

async function login(app, email) {
  const res = await request(app).post(`${API}/auth/login`).send({ email, password: 'Secret123' });
  assert.equal(res.status, 200);
  return res.body.data;
}

async function submitEnquiry(app, payload) {
  const res = await request(app).post(`${API}/contact-enquiries`).send({
    name: 'Visitor One',
    email: 'visitor@example.com',
    subject: 'Question about courses',
    message: 'I would like more information please.',
    category: 'general',
    ...payload,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

describe('Enquiry follow-ups & duplicate highlighting', () => {
  let app;
  let adminToken;
  let adminId;

  before(async () => {
    await startTestDatabase();
    await clearCollections();
    app = await createTestApp();

    const admin = await register(app, 'admin.enquiry@skillbee.test');
    adminId = admin.id || admin.user?.id;
    await promoteToRole('admin.enquiry@skillbee.test', ROLE_SLUGS.ADMIN);
    adminToken = (await login(app, 'admin.enquiry@skillbee.test')).accessToken;
  });

  after(async () => {
    await stopTestDatabase();
  });

  it('schedules a follow-up and notifies admins once when due', async () => {
    const enquiry = await submitEnquiry(app, { email: 'followup@example.com', subject: 'Follow up me' });

    const past = new Date(Date.now() - 60_000).toISOString();
    const set = await request(app)
      .patch(`${API}/admin/contact-enquiries/${enquiry.id}/follow-up`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ followUpAt: past, note: 'Call back tomorrow' });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.ok(set.body.data.followUpAt);
    assert.equal(set.body.data.followUpNote, 'Call back tomorrow');

    const first = await processDueEnquiryFollowUps();
    assert.ok(first.processed >= 1);

    const doc = await ContactEnquiry.findById(enquiry.id).lean();
    assert.ok(doc.followUpNotifiedAt, 'followUpNotifiedAt should be set after notification');

    const notifications = await AppNotification.find({
      type: 'enquiry_follow_up',
      'data.enquiryId': enquiry.id,
    }).lean();
    assert.ok(notifications.length >= 1, 'admin should receive an in-app notification');
    assert.equal(notifications[0].recipientRole, 'admin');

    // Idempotent: a second pass must not notify again.
    const second = await processDueEnquiryFollowUps();
    const afterCount = await AppNotification.countDocuments({
      type: 'enquiry_follow_up',
      'data.enquiryId': enquiry.id,
    });
    assert.equal(afterCount, notifications.length);
    assert.equal(second.processed, 0);
  });

  it('clears a follow-up when followUpAt is null', async () => {
    const enquiry = await submitEnquiry(app, { email: 'clear@example.com', subject: 'Clear me' });
    const future = new Date(Date.now() + 86_400_000).toISOString();
    await request(app)
      .patch(`${API}/admin/contact-enquiries/${enquiry.id}/follow-up`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ followUpAt: future });

    const cleared = await request(app)
      .patch(`${API}/admin/contact-enquiries/${enquiry.id}/follow-up`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ followUpAt: null });
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
    assert.equal(cleared.body.data.followUpAt, null);
  });

  it('filters list by followUp=due / scheduled / none', async () => {
    const due = await submitEnquiry(app, { email: 'filter-due@example.com', subject: 'Due filter' });
    const sched = await submitEnquiry(app, { email: 'filter-sched@example.com', subject: 'Sched filter' });
    const none = await submitEnquiry(app, { email: 'filter-none@example.com', subject: 'None filter' });

    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    for (const [id, at] of [
      [due.id, past],
      [sched.id, future],
    ]) {
      const res = await request(app)
        .patch(`${API}/admin/contact-enquiries/${id}/follow-up`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ followUpAt: at });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    }

    const dueList = await request(app)
      .get(`${API}/admin/contact-enquiries?followUp=due&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(dueList.status, 200);
    const dueIds = dueList.body.data.map((e) => e.id);
    assert.ok(dueIds.includes(due.id));
    assert.ok(!dueIds.includes(sched.id));
    assert.ok(!dueIds.includes(none.id));

    const schedList = await request(app)
      .get(`${API}/admin/contact-enquiries?followUp=scheduled&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`);
    const schedIds = schedList.body.data.map((e) => e.id);
    assert.ok(schedIds.includes(sched.id));
    assert.ok(!schedIds.includes(due.id));

    const noneList = await request(app)
      .get(`${API}/admin/contact-enquiries?followUp=none&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`);
    const noneIds = noneList.body.data.map((e) => e.id);
    assert.ok(noneIds.includes(none.id));
    assert.ok(!noneIds.includes(due.id));
    assert.ok(!noneIds.includes(sched.id));
  });

  it('sort=followup puts scheduled/due follow-ups on top', async () => {
    const withFu = await submitEnquiry(app, { email: 'sort-fu@example.com', subject: 'Has follow-up' });
    const withoutFu = await submitEnquiry(app, { email: 'sort-nofu@example.com', subject: 'No follow-up' });
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const set = await request(app)
      .patch(`${API}/admin/contact-enquiries/${withFu.id}/follow-up`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ followUpAt: future });
    assert.equal(set.status, 200, JSON.stringify(set.body));

    const res = await request(app)
      .get(`${API}/admin/contact-enquiries?sort=followup&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const ids = res.body.data.map((e) => e.id);
    assert.ok(ids.includes(withFu.id) && ids.includes(withoutFu.id));
    assert.ok(ids.indexOf(withFu.id) < ids.indexOf(withoutFu.id), 'follow-up enquiry should sort before non-follow-up');
    // All follow-up enquiries should precede all non-follow-up ones.
    const fuIndexes = ids.map((id, i) => (res.body.data[i].followUpAt ? i : -1)).filter((i) => i >= 0);
    const noFuIndexes = ids.map((id, i) => (res.body.data[i].followUpAt ? -1 : i)).filter((i) => i >= 0);
    assert.ok(fuIndexes.length > 0 && noFuIndexes.length > 0);
    assert.ok(Math.max(...fuIndexes) < Math.min(...noFuIndexes), 'every follow-up row must come before non-follow-up rows');
  });

  it('highlights repeat enquiries only within the same category', async () => {
    const email = 'repeat@example.com';
    await submitEnquiry(app, { email, category: 'pricing', subject: 'Price?' });
    await submitEnquiry(app, { email, category: 'pricing', subject: 'Price again?' });
    await submitEnquiry(app, { email, category: 'technical', subject: 'Different category' });

    const list = await request(app)
      .get(`${API}/admin/contact-enquiries?search=repeat@example.com&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    const rows = list.body.data;
    assert.equal(rows.length, 3);

    const pricing = rows.filter((r) => r.category === 'pricing');
    const technical = rows.filter((r) => r.category === 'technical');
    assert.equal(pricing.length, 2);
    assert.ok(pricing.every((r) => r.duplicateCount === 1), 'same email+category should show duplicateCount=1');
    assert.equal(technical.length, 1);
    assert.equal(technical[0].duplicateCount, 0, 'different category must not be flagged');
  });

  it('schedules a follow-up on a course application and notifies admins once', async () => {
    const appDoc = await LiveCourseApplication.create({
      applicationReference: `LCA-TEST-${Date.now()}`,
      applicationType: 'LIVE_SESSION',
      name: 'App Student',
      email: 'app.student@example.com',
      whatsappNumber: '+919999999999',
      currentCity: 'Mumbai',
      courseInterested: 'DevOps',
      liveCourse: new mongoose.Types.ObjectId(),
      referralSource: 'Website',
      status: 'PENDING',
    });

    // Mirror the admin UI: open detail first, then schedule via the returned id.
    const detail = await request(app)
      .get(`${API}/admin/live-course-applications/${appDoc._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.ok(detail.body.data.id, 'detail payload must expose id');

    const past = new Date(Date.now() - 60_000).toISOString();
    const set = await request(app)
      .patch(`${API}/admin/live-course-applications/${detail.body.data.id}/follow-up`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ followUpAt: past, note: 'Call about batch' });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.ok(set.body.data.application.followUpAt);

    const first = await processDueApplicationFollowUps();
    assert.ok(first.processed >= 1);

    const doc = await LiveCourseApplication.findById(appDoc._id).lean();
    assert.ok(doc.followUpNotifiedAt);

    const notifications = await AppNotification.find({
      type: 'enquiry_follow_up',
      'data.applicationId': appDoc._id.toString(),
    }).lean();
    assert.ok(notifications.length >= 1, 'admin should be notified for application follow-up');

    const second = await processDueApplicationFollowUps();
    const afterCount = await AppNotification.countDocuments({
      type: 'enquiry_follow_up',
      'data.applicationId': appDoc._id.toString(),
    });
    assert.equal(afterCount, notifications.length);
    assert.equal(second.processed, 0);
  });

  it('sort=followup puts scheduled/due follow-ups on top for applications', async () => {
    const withFu = await LiveCourseApplication.create({
      applicationReference: `LCA-SORT-FU-${Date.now()}`,
      applicationType: 'PRERECORDED',
      name: 'Sort Fu',
      email: 'sort.fu@example.com',
      whatsappNumber: '+919999999998',
      currentCity: 'Delhi',
      courseInterested: 'DevOps',
      liveCourse: new mongoose.Types.ObjectId(),
      referralSource: 'Website',
      status: 'PENDING',
      followUpAt: new Date(Date.now() + 86_400_000),
    });
    const withoutFu = await LiveCourseApplication.create({
      applicationReference: `LCA-SORT-NOFU-${Date.now()}`,
      applicationType: 'PRERECORDED',
      name: 'Sort NoFu',
      email: 'sort.nofu@example.com',
      whatsappNumber: '+919999999997',
      currentCity: 'Delhi',
      courseInterested: 'DevOps',
      liveCourse: new mongoose.Types.ObjectId(),
      referralSource: 'Website',
      status: 'PENDING',
    });

    const res = await request(app)
      .get(`${API}/admin/live-course-applications?sort=followup&limit=100`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const ids = res.body.data.map((e) => e.id);
    assert.ok(ids.includes(withFu._id.toString()) && ids.includes(withoutFu._id.toString()));
    assert.ok(
      ids.indexOf(withFu._id.toString()) < ids.indexOf(withoutFu._id.toString()),
      'follow-up application should sort before non-follow-up'
    );
  });

  it('requires enquiries.manage permission for follow-up updates', async () => {
    const student = await register(app, 'student.enquiry@skillbee.test');
    const studentToken = student.accessToken || (await login(app, 'student.enquiry@skillbee.test')).accessToken;
    const enquiry = await submitEnquiry(app, { email: 'perm@example.com', subject: 'Perm check' });

    const res = await request(app)
      .patch(`${API}/admin/contact-enquiries/${enquiry.id}/follow-up`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ followUpAt: new Date(Date.now() + 3600_000).toISOString() });
    assert.ok([401, 403].includes(res.status), `expected 401/403, got ${res.status}`);
  });
});
