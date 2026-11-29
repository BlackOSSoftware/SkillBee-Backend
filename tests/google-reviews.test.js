import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {
  clearCollections,
  createTestApp,
  promoteToRole,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/setup.js';
import { ROLE_SLUGS } from '../src/config/security.js';
import { GoogleReview } from '../src/models/GoogleReview.js';
import { GoogleIntegrationSettings } from '../src/models/GoogleIntegrationSettings.js';
import { CourseReview } from '../src/models/CourseReview.js';
import { Course } from '../src/models/Course.js';
import { CourseEnrollment } from '../src/models/CourseEnrollment.js';
import { User } from '../src/models/User.js';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';

const API = '/api/v1';

async function register(app, email) {
  const res = await request(app).post(`${API}/auth/register`).send({
    firstName: 'Rev',
    lastName: 'User',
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

describe('Google reviews & unified testimonials', () => {
  let app;
  let superToken;
  let adminToken;
  let studentId;
  let courseId;

  before(async () => {
    await startTestDatabase();
    await clearCollections();
    app = await createTestApp();

    await register(app, 'super.reviews@skillbee.test');
    await promoteToRole('super.reviews@skillbee.test', ROLE_SLUGS.SUPER_ADMIN);
    superToken = (await login(app, 'super.reviews@skillbee.test')).accessToken;

    await register(app, 'admin.reviews@skillbee.test');
    await promoteToRole('admin.reviews@skillbee.test', ROLE_SLUGS.ADMIN);
    adminToken = (await login(app, 'admin.reviews@skillbee.test')).accessToken;

    const student = await register(app, 'student.reviews@skillbee.test');
    studentId = student.user.id;

    const course = await Course.create({
      title: 'Review Course',
      slug: `review-course-${Date.now()}`,
      status: 'published',
      pricing: { type: 'free', regularPrice: 0, currency: 'INR' },
    });
    courseId = course._id;
    await CourseEnrollment.create({
      courseId,
      studentId,
      status: 'active',
      enrollmentType: 'manual',
      source: 'manual',
    });
    await CourseReview.create({
      courseId,
      studentId,
      enrollmentId: new mongoose.Types.ObjectId(),
      rating: 5,
      comment: 'Excellent training program, very practical.',
      status: 'approved',
    });
    await CourseReview.create({
      courseId,
      studentId: new mongoose.Types.ObjectId(),
      enrollmentId: new mongoose.Types.ObjectId(),
      rating: 2,
      comment: 'Pending review should not appear.',
      status: 'pending',
    });

    await GoogleReview.create({
      externalReviewId: 'g-1',
      authorName: 'Google User One',
      reviewText: 'Great learning experience.',
      rating: 5,
      publishedAt: new Date('2026-01-10'),
    });
    await GoogleReview.create({
      externalReviewId: 'g-2',
      authorName: 'Google User Two',
      reviewText: 'Deleted review stays hidden.',
      rating: 1,
      publishedAt: new Date('2026-01-05'),
      isDeleted: true,
    });
    await GoogleIntegrationSettings.create({
      key: 'default',
      accountId: 'accounts/123',
      locationId: 'locations/456',
      totalReviewCount: 42,
      averageRating: 4.6,
      lastSyncStatus: 'success',
    });
  });

  after(async () => {
    await stopTestDatabase();
  });

  it('public testimonials merges sources and hides pending/deleted', async () => {
    const res = await request(app).get(`${API}/testimonials?source=all`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { reviews, summary } = res.body.data;
    assert.equal(reviews.length, 2, '1 skillbee approved + 1 google non-deleted');
    assert.ok(reviews.every((r) => ['GOOGLE', 'SKILLBEE'].includes(r.source)));
    assert.ok(!reviews.some((r) => r.reviewText.includes('Pending review')));
    assert.ok(!reviews.some((r) => r.reviewText.includes('Deleted review')));
    assert.equal(summary.skillbeeReviewCount, 1);
    assert.equal(summary.googleReviewCount, 42);
    assert.equal(summary.googleAverageRating, 4.6);
    // No title / placement fields leak
    assert.ok(!JSON.stringify(reviews).includes('title'));
  });

  it('filters by source', async () => {
    const google = await request(app).get(`${API}/testimonials?source=google`);
    assert.equal(google.body.data.reviews.length, 1);
    assert.equal(google.body.data.reviews[0].source, 'GOOGLE');

    const skillbee = await request(app).get(`${API}/testimonials?source=skillbee`);
    assert.equal(skillbee.body.data.reviews.length, 1);
    assert.equal(skillbee.body.data.reviews[0].source, 'SKILLBEE');
    assert.equal(skillbee.body.data.reviews[0].authorName, 'Rev User');
  });

  it('paginates correctly', async () => {
    const res = await request(app).get(`${API}/testimonials?page=1&limit=1`);
    assert.equal(res.body.data.reviews.length, 1);
    assert.equal(res.body.data.pagination.total, 2);
    assert.equal(res.body.data.pagination.totalPages, 2);
    const page2 = await request(app).get(`${API}/testimonials?page=2&limit=1`);
    assert.equal(page2.body.data.reviews.length, 1);
  });

  it('admin google-reviews endpoints require super admin', async () => {
    const status = await request(app).get(`${API}/admin/google-reviews/status`).set('Authorization', `Bearer ${adminToken}`);
    assert.equal(status.status, 403);
    const unauth = await request(app).get(`${API}/admin/google-reviews/status`);
    assert.equal(unauth.status, 401);
  });

  it('super admin can read status, settings and synced reviews', async () => {
    const status = await request(app).get(`${API}/admin/google-reviews/status`).set('Authorization', `Bearer ${superToken}`);
    assert.equal(status.status, 200);
    assert.equal(status.body.data.accountId, 'accounts/123');
    assert.equal(status.body.data.totalReviewCount, 42);

    const list = await request(app).get(`${API}/admin/google-reviews`).set('Authorization', `Bearer ${superToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.reviews.length, 2, 'includes deleted for audit');

    const upd = await request(app)
      .put(`${API}/admin/google-reviews/settings`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ accountId: 'accounts/999', locationId: 'locations/888' });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.accountId, 'accounts/999');
  });

  it('sync returns not-configured error when integration disabled', async () => {
    const prev = env.GOOGLE_REVIEWS_ENABLED;
    env.GOOGLE_REVIEWS_ENABLED = false;
    try {
      const res = await request(app).post(`${API}/admin/google-reviews/sync`).set('Authorization', `Bearer ${superToken}`);
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'GOOGLE_NOT_CONFIGURED');
    } finally {
      env.GOOGLE_REVIEWS_ENABLED = prev;
    }
  });

  it('does not duplicate google reviews on repeated upsert key', async () => {
    await GoogleReview.updateOne(
      { externalReviewId: 'g-1' },
      { $set: { reviewText: 'Updated text' } }
    );
    const count = await GoogleReview.countDocuments({ externalReviewId: 'g-1' });
    assert.equal(count, 1);
    const doc = await GoogleReview.findOne({ externalReviewId: 'g-1' }).lean();
    assert.equal(doc.reviewText, 'Updated text');
  });
});
