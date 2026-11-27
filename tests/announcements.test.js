import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import {
  clearCollections,
  createTestApp,
  promoteToRole,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/setup.js';
import { ROLE_SLUGS } from '../src/config/security.js';

const API = '/api/v1';

async function register(app, email) {
  const res = await request(app).post(`${API}/auth/register`).send({
    firstName: 'Ann',
    lastName: 'User',
    email,
    password: 'Secret123',
  });
  assert.equal(res.status, 201);
  return res.body.data;
}

async function login(app, email) {
  const res = await request(app)
    .post(`${API}/auth/login`)
    .send({ email, password: 'Secret123' });
  assert.equal(res.status, 200);
  return res.body.data;
}

describe('Announcements', () => {
  let app;
  let adminToken;
  let studentToken;

  before(async () => {
    await startTestDatabase();
    app = await createTestApp();
  });

  after(async () => {
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await clearCollections();
    await register(app, 'admin.ann@skillbee.test');
    await promoteToRole('admin.ann@skillbee.test', ROLE_SLUGS.SUPER_ADMIN);
    adminToken = (await login(app, 'admin.ann@skillbee.test')).accessToken;
    studentToken = (await register(app, 'student.ann@skillbee.test')).accessToken;
  });

  it('admin can create, list, update, deactivate and delete announcements', async () => {
    const created = await request(app)
      .post(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'New batch starting soon', link: 'https://skillbee.test/courses' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.data.id;
    assert.equal(created.body.data.isActive, true);

    const second = await request(app)
      .post(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Holiday offer live', isActive: false });
    assert.equal(second.status, 201);

    const list = await request(app)
      .get(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 2);
    assert.equal(list.body.pagination.total, 2);

    const patched = await request(app)
      .patch(`${API}/admin/announcements/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false, message: 'Updated message' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.isActive, false);
    assert.equal(patched.body.data.message, 'Updated message');

    const removed = await request(app)
      .delete(`${API}/admin/announcements/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(removed.status, 200);

    const afterDelete = await request(app)
      .get(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(afterDelete.body.data.length, 1);
  });

  it('public endpoint returns only active announcements', async () => {
    await request(app)
      .post(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Visible announcement' });
    await request(app)
      .post(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Hidden announcement', isActive: false });

    const pub = await request(app).get(`${API}/public/announcements`);
    assert.equal(pub.status, 200);
    assert.equal(pub.body.success, true);
    assert.equal(pub.body.data.length, 1);
    assert.equal(pub.body.data[0].message, 'Visible announcement');
    assert.equal(pub.body.data[0].isActive, undefined);
  });

  it('non-admin cannot manage announcements', async () => {
    const res = await request(app)
      .get(`${API}/admin/announcements`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(res.status, 403);
  });
});
