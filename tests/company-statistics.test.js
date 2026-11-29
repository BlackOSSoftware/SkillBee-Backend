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
import { CompanyStatistics } from '../src/models/CompanyStatistics.js';

const API = '/api/v1';

async function register(app, email) {
  const res = await request(app).post(`${API}/auth/register`).send({
    firstName: 'Stats',
    lastName: 'Admin',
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

describe('Company statistics', () => {
  let app;
  let superToken;
  let adminToken;

  before(async () => {
    await startTestDatabase();
    await clearCollections();
    app = await createTestApp();

    await register(app, 'super.stats@skillbee.test');
    await promoteToRole('super.stats@skillbee.test', ROLE_SLUGS.SUPER_ADMIN);
    superToken = (await login(app, 'super.stats@skillbee.test')).accessToken;

    await register(app, 'plain.stats@skillbee.test');
    await promoteToRole('plain.stats@skillbee.test', ROLE_SLUGS.ADMIN);
    adminToken = (await login(app, 'plain.stats@skillbee.test')).accessToken;
  });

  after(async () => {
    await stopTestDatabase();
  });

  it('returns zeroed public statistics before first update', async () => {
    const res = await request(app).get(`${API}/company-statistics`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.yearsInBusiness, 0);
    assert.equal(res.body.data.students, 0);
    assert.equal(res.body.data.courses, 0);
    assert.ok(res.body.data.updatedAt);
  });

  it('rejects non-super-admin updates', async () => {
    const res = await request(app)
      .put(`${API}/admin/company-statistics`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ yearsInBusiness: 3, students: 10, placements: 5, lecturers: 2, staff: 4, courses: 6 });
    assert.equal(res.status, 403, JSON.stringify(res.body));
  });

  it('rejects unauthenticated admin access', async () => {
    const res = await request(app).get(`${API}/admin/company-statistics`);
    assert.equal(res.status, 401);
  });

  it('validates negative and non-integer values', async () => {
    const negative = await request(app)
      .put(`${API}/admin/company-statistics`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ yearsInBusiness: -1, students: 0, placements: 0, lecturers: 0, staff: 0, courses: 0 });
    assert.equal(negative.status, 400, JSON.stringify(negative.body));

    const missing = await request(app)
      .put(`${API}/admin/company-statistics`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ yearsInBusiness: 3, students: 10 });
    assert.equal(missing.status, 400);
  });

  it('updates all six stats as super admin and persists them', async () => {
    const payload = { yearsInBusiness: 3, students: 120, placements: 85, lecturers: 9, staff: 14, courses: 22 };
    const res = await request(app)
      .put(`${API}/admin/company-statistics`)
      .set('Authorization', `Bearer ${superToken}`)
      .send(payload);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.students, 120);
    assert.ok(res.body.data.updatedBy?.id || res.body.data.updatedBy);

    const doc = await CompanyStatistics.findOne({ key: 'default' }).lean();
    assert.equal(doc.students, 120);
    assert.equal(doc.yearsInBusiness, 3);

    const pub = await request(app).get(`${API}/company-statistics`);
    assert.equal(pub.body.data.students, 120, 'public API should reflect update');
    assert.equal(pub.body.data.placements, 85);
  });

  it('keeps a single statistics record after repeated updates', async () => {
    await request(app)
      .put(`${API}/admin/company-statistics`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ yearsInBusiness: 4, students: 130, placements: 90, lecturers: 10, staff: 15, courses: 25 });
    const count = await CompanyStatistics.countDocuments({});
    assert.equal(count, 1, 'singleton record must not duplicate');
  });
});
