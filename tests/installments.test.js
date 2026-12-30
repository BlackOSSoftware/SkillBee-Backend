import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import {
  clearCollections,
  createTestApp,
  startTestDatabase,
  stopTestDatabase,
} from './helpers/setup.js';
import { ROLE_SLUGS } from '../src/config/security.js';
import { setRazorpayFactoryForTests } from '../src/services/payments/razorpay.service.js';
import { CourseEnrollment } from '../src/models/CourseEnrollment.js';
import { Order } from '../src/models/Order.js';

const API = '/api/v1';
const KEY_SECRET = 'test_razorpay_secret_key_value';

const thumbnail = {
  publicId: 'skillbee/courses/csv-inst-thumb',
  secureUrl: 'https://res.cloudinary.com/demo/image/upload/skillbee/courses/csv-inst-thumb.jpg',
  width: 1280,
  height: 720,
  format: 'jpg',
  bytes: 120000,
};

async function login(app, email, password = 'Secret123') {
  const res = await request(app).post(`${API}/auth/login`).send({ email, password });
  assert.equal(res.status, 200);
  return res.body.data;
}

/** Create a verified user directly — register API now requires email OTP. */
async function createUser(email, roleSlug) {
  const { User } = await import('../src/models/User.js');
  const { Role } = await import('../src/models/Role.js');
  const role = await Role.findBySlug(roleSlug);
  const user = new User({
    firstName: 'Test',
    lastName: 'User',
    email,
    roleId: role._id,
    emailVerified: true,
  });
  await user.setPassword('Secret123');
  await user.save();
  return user;
}

/** Create a Razorpay order + verify it for the given Skillbee order. */
async function payOrder(app, token, orderId, amountPaise) {
  const createPay = await request(app)
    .post(`${API}/payments/razorpay/create-order`)
    .set('Authorization', `Bearer ${token}`)
    .send({ orderId });
  assert.equal(createPay.status, 201, JSON.stringify(createPay.body));
  assert.equal(createPay.body.data.amountPaise, amountPaise);

  const rzOrderId = createPay.body.data.razorpayOrderId;
  const paymentId = `pay_${orderId}_${Date.now()}`;
  const signature = crypto
    .createHmac('sha256', KEY_SECRET)
    .update(`${rzOrderId}|${paymentId}`)
    .digest('hex');

  setRazorpayFactoryForTests(() => ({
    orders: {
      create: async ({ amount, currency, receipt }) => ({
        id: `order_mock_${receipt}`,
        amount,
        currency,
      }),
    },
    payments: {
      fetch: async (id) => ({
        id,
        order_id: rzOrderId,
        amount: amountPaise,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      }),
      refund: async (pid, { amount }) => ({
        id: `rfnd_${pid}`,
        payment_id: pid,
        amount,
        status: 'processed',
      }),
    },
  }));

  const verify = await request(app)
    .post(`${API}/payments/razorpay/verify`)
    .set('Authorization', `Bearer ${token}`)
    .send({
      orderId,
      razorpay_order_id: rzOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  assert.equal(verify.body.data.success, true);
  return verify.body.data;
}

describe('Installment (partial payment) flow', () => {
  let app;
  let adminToken;
  let studentToken;
  let studentId;
  let student2Token;
  let student2Id;
  let instructorId;
  let categoryId;
  let courseId;
  let plainCourseId;
  let lessonIds = [];

  const PRICE_PAISE = 500000; // ₹5,000
  const PARTS = 4;
  const PART_PAISE = 125000; // ₹1,250 each

  before(async () => {
    await startTestDatabase();
    app = await createTestApp();
    setRazorpayFactoryForTests(() => ({
      orders: {
        create: async ({ amount, currency, receipt }) => ({
          id: `order_mock_${receipt}`,
          amount,
          currency,
        }),
      },
      payments: {
        fetch: async (id) => ({
          id,
          status: 'captured',
          method: 'upi',
        }),
        refund: async (pid, { amount }) => ({
          id: `rfnd_${pid}`,
          payment_id: pid,
          amount,
          status: 'processed',
        }),
      },
    }));
  });

  after(async () => {
    setRazorpayFactoryForTests(null);
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await clearCollections();
    lessonIds = [];

    await createUser('admin.inst@skillbee.test', ROLE_SLUGS.ADMIN);
    adminToken = (await login(app, 'admin.inst@skillbee.test')).accessToken;

    await createUser('student.inst@skillbee.test', ROLE_SLUGS.STUDENT);
    const s1 = await login(app, 'student.inst@skillbee.test');
    studentToken = s1.accessToken;
    studentId = s1.user.id;

    await createUser('student2.inst@skillbee.test', ROLE_SLUGS.STUDENT);
    const s2 = await login(app, 'student2.inst@skillbee.test');
    student2Token = s2.accessToken;
    student2Id = s2.user.id;

    await createUser('instructor.inst@skillbee.test', ROLE_SLUGS.INSTRUCTOR);
    instructorId = (await login(app, 'instructor.inst@skillbee.test')).user.id;

    const category = await request(app)
      .post(`${API}/admin/course-categories`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'CSV Installments', description: 'Partial pay' });
    assert.equal(category.status, 201);
    categoryId = category.body.data.category.id;

    // Course with partial payment enabled: ₹5,000 in 4 parts.
    const course = await request(app)
      .post(`${API}/admin/courses`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Installment Course',
        description: '<p>Pay in parts</p>',
        thumbnail,
        categoryIds: [categoryId],
        instructorIds: [instructorId],
        pricing: {
          type: 'paid',
          regularPrice: 5000,
          salePrice: 5000,
          currency: 'INR',
          partialPayment: { enabled: true, installments: 4 },
        },
      });
    assert.equal(course.status, 201, JSON.stringify(course.body));
    courseId = course.body.data.course.id;

    // Plain paid course without partial payment.
    const plain = await request(app)
      .post(`${API}/admin/courses`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Plain Paid Course',
        description: '<p>No installments</p>',
        thumbnail,
        categoryIds: [categoryId],
        instructorIds: [instructorId],
        pricing: { type: 'paid', regularPrice: 2000, salePrice: 2000, currency: 'INR' },
      });
    assert.equal(plain.status, 201, JSON.stringify(plain.body));
    plainCourseId = plain.body.data.course.id;
    await request(app)
      .patch(`${API}/admin/courses/${plainCourseId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'published' });

    // 4 published lessons → each installment unlocks 1 lesson.
    const topic = await request(app)
      .post(`${API}/admin/courses/${courseId}/topics`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Module 1', description: 't' });
    assert.equal(topic.status, 201);
    const topicId = topic.body.data.topic.id;
    await request(app)
      .patch(`${API}/admin/topics/${topicId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'published' });

    for (let i = 1; i <= 4; i += 1) {
      const lesson = await request(app)
        .post(`${API}/admin/topics/${topicId}/lessons`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: `Lesson ${i}`,
          type: 'text',
          textContent: { body: `<p>Body ${i}</p>`, format: 'html' },
          isRequired: true,
        });
      assert.equal(lesson.status, 201, JSON.stringify(lesson.body));
      const lid = lesson.body.data.lesson.id;
      lessonIds.push(lid);
      await request(app)
        .patch(`${API}/admin/lessons/${lid}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'published' });
    }

    await request(app)
      .patch(`${API}/admin/courses/${courseId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'published' });
  });

  async function checkoutInstallments(token, courseIds = [courseId]) {
    return request(app)
      .post(`${API}/student/checkout`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        courseIds,
        paymentOption: 'installments',
        billing: { fullName: 'Inst Student' },
      });
  }

  async function myEnrollmentId(token) {
    const res = await request(app)
      .get(`${API}/student/my-courses`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const row = res.body.data.courses.find((c) => c.course.id === courseId);
    assert.ok(row, 'enrollment row missing');
    return row;
  }

  async function curriculum(token) {
    const res = await request(app)
      .get(`${API}/learning/courses/${courseId}/curriculum`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body.data.topics.flatMap((t) => t.lessons);
  }

  it('checkout with paymentOption=installments charges only the first part', async () => {
    const res = await checkoutInstallments(studentToken);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const { order, requiresPayment } = res.body.data;
    assert.equal(requiresPayment, true);
    assert.equal(order.paymentKind, 'installment');
    assert.equal(order.installmentIndex, 1);
    assert.equal(order.installmentCount, 4);
    assert.equal(order.planTotalPaise, PRICE_PAISE);
    assert.equal(order.totalPaise, PART_PAISE);
    assert.deepEqual(order.installmentSchedule, [
      PART_PAISE,
      PART_PAISE,
      PART_PAISE,
      PART_PAISE,
    ]);
  });

  it('rejects installments for multi-course checkout', async () => {
    const res = await checkoutInstallments(studentToken, [courseId, plainCourseId]);
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'INSTALLMENTS_SINGLE_COURSE');
  });

  it('rejects installments when course has not enabled partial payment', async () => {
    const res = await request(app)
      .post(`${API}/student/checkout`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseIds: [plainCourseId], paymentOption: 'installments' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'INSTALLMENTS_NOT_ENABLED');
  });

  it('full payment checkout on installment course grants full access immediately', async () => {
    const res = await request(app)
      .post(`${API}/student/checkout`)
      .set('Authorization', `Bearer ${student2Token}`)
      .send({
        courseIds: [courseId],
        paymentOption: 'full',
        billing: { fullName: 'Full Buyer' },
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const order = res.body.data.order;
    assert.equal(order.totalPaise, PRICE_PAISE);
    assert.notEqual(order.paymentKind, 'installment');

    await payOrder(app, student2Token, order.id, PRICE_PAISE);

    const row = await myEnrollmentId(student2Token);
    assert.equal(row.paymentPlan, null);

    const lessons = await curriculum(student2Token);
    assert.equal(lessons.length, 4);
    assert.ok(lessons.every((l) => !l.paymentLocked && !l.locked));

    // Every lesson content is reachable.
    for (const lid of lessonIds) {
      const l = await request(app)
        .get(`${API}/learning/lessons/${lid}`)
        .set('Authorization', `Bearer ${student2Token}`);
      assert.equal(l.status, 200, `lesson ${lid} should be accessible`);
    }
  });

  it('first installment unlocks only the paid fraction of lessons', async () => {
    const checkout = await checkoutInstallments(studentToken);
    assert.equal(checkout.status, 201, JSON.stringify(checkout.body));
    await payOrder(app, studentToken, checkout.body.data.order.id, PART_PAISE);

    const row = await myEnrollmentId(studentToken);
    assert.equal(row.enrollmentStatus, 'active');
    const plan = row.paymentPlan;
    assert.ok(plan, 'paymentPlan missing from my-courses');
    assert.equal(plan.type, 'installments');
    assert.equal(plan.totalPaise, PRICE_PAISE);
    assert.equal(plan.paidPaise, PART_PAISE);
    assert.equal(plan.fullyPaid, false);
    assert.equal(plan.nextInstallment.index, 2);
    assert.equal(plan.nextInstallment.amountPaise, PART_PAISE);

    const enrollment = await CourseEnrollment.findOne({
      studentId,
      courseId,
    });
    assert.equal(enrollment.status, 'active');
    assert.equal(enrollment.paymentPlan.paidPaise, PART_PAISE);

    // Curriculum: lesson 1 unlocked, lessons 2-4 paymentLocked.
    const lessons = await curriculum(studentToken);
    assert.equal(lessons.length, 4);
    assert.equal(lessons[0].paymentLocked, false);
    assert.equal(lessons[0].locked, false);
    assert.ok(lessons[0].content, 'unlocked lesson should include content');
    for (const l of lessons.slice(1)) {
      assert.equal(l.paymentLocked, true, `${l.title} should be paymentLocked`);
      assert.equal(l.locked, true);
      assert.equal(l.content, undefined, 'locked lesson must not leak content');
    }

    // Lesson endpoints enforce the gate.
    const ok = await request(app)
      .get(`${API}/learning/lessons/${lessonIds[0]}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(ok.status, 200);

    const blocked = await request(app)
      .get(`${API}/learning/lessons/${lessonIds[1]}`)
      .set('Authorization', `Bearer ${studentToken}`);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error?.code, 'PAYMENT_PENDING');

    // Completing a locked lesson is rejected.
    const complete = await request(app)
      .post(`${API}/student/lessons/${lessonIds[1]}/complete`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    assert.equal(complete.status, 403);
    assert.equal(complete.body.error?.code, 'PAYMENT_PENDING');
  });

  it('installment-payment endpoint creates, reuses and pays the next part', async () => {
    // Enroll via first installment.
    const checkout = await checkoutInstallments(studentToken);
    await payOrder(app, studentToken, checkout.body.data.order.id, PART_PAISE);
    const row = await myEnrollmentId(studentToken);
    const enrollmentId = row.enrollmentId;

    // Next installment order.
    const next = await request(app)
      .post(`${API}/student/enrollments/${enrollmentId}/installment-payment`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mode: 'next' });
    assert.equal(next.status, 201, JSON.stringify(next.body));
    const nextOrder = next.body.data.order;
    assert.equal(nextOrder.paymentKind, 'installment');
    assert.equal(nextOrder.installmentIndex, 2);
    assert.equal(nextOrder.totalPaise, PART_PAISE);
    assert.equal(nextOrder.enrollmentId, enrollmentId);

    // Repeated call reuses the same pending order (no duplicates).
    const again = await request(app)
      .post(`${API}/student/enrollments/${enrollmentId}/installment-payment`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mode: 'next' });
    assert.ok([200, 201].includes(again.status), JSON.stringify(again.body));
    assert.equal(again.body.data.order.id, nextOrder.id);
    const pendingCount = await Order.countDocuments({
      enrollmentId,
      paymentStatus: 'pending',
    });
    assert.equal(pendingCount, 1);

    // Pay it → 50% paid → 2 lessons unlocked.
    await payOrder(app, studentToken, nextOrder.id, PART_PAISE);
    const row2 = await myEnrollmentId(studentToken);
    assert.equal(row2.paymentPlan.paidPaise, PART_PAISE * 2);
    assert.equal(row2.paymentPlan.fullyPaid, false);
    assert.equal(row2.paymentPlan.nextInstallment.index, 3);

    const lessons = await curriculum(studentToken);
    assert.equal(lessons[0].paymentLocked, false);
    assert.equal(lessons[1].paymentLocked, false);
    assert.equal(lessons[2].paymentLocked, true);
    assert.equal(lessons[3].paymentLocked, true);
  });

  it('mode=full settles the remaining balance and unlocks everything', async () => {
    const checkout = await checkoutInstallments(studentToken);
    await payOrder(app, studentToken, checkout.body.data.order.id, PART_PAISE);
    const row = await myEnrollmentId(studentToken);

    const full = await request(app)
      .post(`${API}/student/enrollments/${row.enrollmentId}/installment-payment`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mode: 'full' });
    assert.equal(full.status, 201, JSON.stringify(full.body));
    const fullOrder = full.body.data.order;
    assert.equal(fullOrder.totalPaise, PRICE_PAISE - PART_PAISE);
    assert.equal(fullOrder.installmentIndex, null);

    await payOrder(app, studentToken, fullOrder.id, PRICE_PAISE - PART_PAISE);

    const row2 = await myEnrollmentId(studentToken);
    assert.equal(row2.paymentPlan.fullyPaid, true);
    assert.equal(row2.paymentPlan.remainingPaise, 0);
    assert.equal(row2.paymentPlan.nextInstallment, null);

    const lessons = await curriculum(studentToken);
    assert.ok(lessons.every((l) => !l.paymentLocked && !l.locked));

    // Plan fully paid → further installment payments rejected.
    const again = await request(app)
      .post(`${API}/student/enrollments/${row.enrollmentId}/installment-payment`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ mode: 'next' });
    assert.equal(again.status, 409);
    assert.equal(again.body.error?.code, 'PLAN_ALREADY_PAID');
  });

  it('installment-payment requires an installment plan', async () => {
    // student2 bought the same course with a full payment — no plan.
    const checkout = await request(app)
      .post(`${API}/student/checkout`)
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ courseIds: [courseId], billing: { fullName: 'Full' } });
    assert.equal(checkout.status, 201);
    await payOrder(app, student2Token, checkout.body.data.order.id, PRICE_PAISE);
    const row = await myEnrollmentId(student2Token);

    const res = await request(app)
      .post(`${API}/student/enrollments/${row.enrollmentId}/installment-payment`)
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ mode: 'next' });
    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'NO_INSTALLMENT_PLAN');
  });

  it('installment-payment rejects other students’ enrollments', async () => {
    const checkout = await checkoutInstallments(studentToken);
    await payOrder(app, studentToken, checkout.body.data.order.id, PART_PAISE);
    const row = await myEnrollmentId(studentToken);

    const res = await request(app)
      .post(`${API}/student/enrollments/${row.enrollmentId}/installment-payment`)
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ mode: 'next' });
    assert.equal(res.status, 404);
  });
});
