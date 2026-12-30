import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { Course } from '../../../models/Course.js';
import { Order } from '../../../models/Order.js';
import { QuizAttempt } from '../../../models/QuizAttempt.js';
import { consumeCouponUsage } from './coupon.service.js';
import { allocateInvoiceNumber } from './orderNumber.service.js';
import { generateInvoicePdf } from './invoice.service.js';
import { sendNotificationEmail } from '../../../services/notifications/email.service.js';
import { invalidateCommerceCaches } from '../../../services/cache/invalidation.service.js';
import { invalidateEnrollmentCaches } from '../../../services/cache/invalidation.service.js';
import { recalculateEnrollmentProgress } from '../../enrollment/services/progress.service.js';
import { clearCartForStudent } from './cart.service.js';

/** Fresh access window for a new enrollment, based on course expiry settings. */
function computeEnrollmentExpiry(course) {
  if (course?.expiry?.enabled && course.expiry.durationValue) {
    const msMap = {
      minutes: 60 * 1000,
      hours: 60 * 60 * 1000,
      days: 24 * 60 * 60 * 1000,
      weeks: 7 * 24 * 60 * 60 * 1000,
    };
    const unit = course.expiry.durationUnit || 'days';
    const ms = (msMap[unit] || msMap.days) * course.expiry.durationValue;
    return new Date(Date.now() + ms);
  }
  return null;
}

/**
 * Fulfill an installment order: create the enrollment (first payment) or
 * update paymentPlan on the existing enrollment (subsequent payments /
 * full payoff). Access is gated by paidShare — see enrollmentAccess.service.
 */
async function fulfillInstallmentOrder(order, item, course, actorId) {
  const now = new Date();
  const courseId = item.courseId;
  const schedule =
    Array.isArray(order.installmentSchedule) && order.installmentSchedule.length
      ? order.installmentSchedule
      : null;
  const idx = order.installmentIndex ?? null; // 1-based; null = full payoff

  let enrollment = await CourseEnrollment.findOne({
    courseId,
    studentId: order.studentId,
    deletedAt: null,
  });

  if (!enrollment) {
    // First installment — create enrollment with the payment plan.
    const total = order.planTotalPaise ?? order.totalPaise;
    const inst = (schedule && schedule.length ? schedule : [total]).map((amt, i) => ({
      index: i + 1,
      amountPaise: amt,
      status: 'pending',
    }));
    let paid = 0;
    if (idx) {
      const target = inst[idx - 1];
      if (target) {
        target.status = 'paid';
        target.paidAt = now;
        target.orderId = order._id;
        paid = target.amountPaise;
      }
    } else {
      inst.forEach((t) => {
        t.status = 'paid';
        t.paidAt = now;
        t.orderId = order._id;
      });
      paid = total;
    }
    enrollment = new CourseEnrollment({
      courseId,
      studentId: order.studentId,
      status: 'active',
      enrollmentType: 'purchase',
      source: 'purchase',
      enrolledAt: now,
      enrolledBy: actorId,
      expiresAt: computeEnrollmentExpiry(course),
      paymentPlan: {
        type: 'installments',
        totalPaise: total,
        paidPaise: paid,
        installments: inst,
      },
    });
    enrollment.pushHistory({
      action: 'created',
      toStatus: 'active',
      actorId,
      reason: `Order ${order.orderNumber} — installment ${idx ?? 'full'}`,
      meta: { orderId: order._id.toString(), orderNumber: order.orderNumber },
    });
    await enrollment.save();
    try {
      await recalculateEnrollmentProgress(enrollment._id, { actorId });
    } catch {
      /* progress optional */
    }
    await invalidateEnrollmentCaches({
      studentId: order.studentId.toString(),
      courseId: courseId.toString(),
      enrollmentId: enrollment._id.toString(),
    });
    return {
      courseId: courseId.toString(),
      enrollmentId: enrollment._id.toString(),
      created: true,
    };
  }

  // Existing enrollment — update the plan.
  const plan = enrollment.paymentPlan;
  if (!plan || plan.type !== 'installments') {
    // No installment plan (e.g. admin-granted full access) — nothing to update.
    return {
      courseId: courseId.toString(),
      enrollmentId: enrollment._id.toString(),
      created: false,
      skipped: true,
      reason: 'no_installment_plan',
    };
  }

  if (idx) {
    const target = (plan.installments || []).find((i) => i.index === idx);
    if (target && target.status !== 'paid') {
      target.status = 'paid';
      target.paidAt = now;
      target.orderId = order._id;
    }
    plan.paidPaise = (plan.installments || [])
      .filter((i) => i.status === 'paid')
      .reduce((sum, i) => sum + (i.amountPaise || 0), 0);
  } else {
    // Full payoff — settle everything remaining.
    (plan.installments || []).forEach((t) => {
      if (t.status !== 'paid') {
        t.status = 'paid';
        t.paidAt = now;
        t.orderId = order._id;
      }
    });
    plan.paidPaise = plan.totalPaise;
  }

  // A received payment reactivates an expired enrollment with a fresh
  // access window; revoked/suspended enrollments stay untouched (admin decision).
  if (enrollment.status === 'expired') {
    const from = enrollment.status;
    enrollment.status = 'active';
    enrollment.expiresAt = computeEnrollmentExpiry(course) || enrollment.expiresAt;
    enrollment.revokedAt = null;
    enrollment.revokedBy = null;
    enrollment.revocationReason = null;
    enrollment.pushHistory({
      action: 'reactivated',
      fromStatus: from,
      toStatus: 'active',
      actorId,
      reason: `Installment payment received — Order ${order.orderNumber}`,
      meta: { orderId: order._id.toString(), orderNumber: order.orderNumber },
    });
  }

  enrollment.pushHistory({
    action: 'updated',
    toStatus: enrollment.status,
    actorId,
    reason: `Installment ${idx ?? 'full payoff'} paid — Order ${order.orderNumber}`,
    meta: {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      installmentIndex: idx,
      paidPaise: plan.paidPaise,
      totalPaise: plan.totalPaise,
    },
  });
  await enrollment.save();
  await invalidateEnrollmentCaches({
    studentId: order.studentId.toString(),
    courseId: courseId.toString(),
    enrollmentId: enrollment._id.toString(),
  });
  return {
    courseId: courseId.toString(),
    enrollmentId: enrollment._id.toString(),
    created: false,
  };
}

/**
 * Idempotent enrollment activation for all order items.
 * Repurchasing an expired/revoked enrollment archives the old record and
 * starts a fresh enrollment (progress + quiz attempts reset).
 */
export async function activateEnrollmentsForOrder(order, { actorId = null, source = 'purchase' } = {}) {
  const results = [];
  for (const item of order.items) {
    const course = await Course.findById(item.courseId).select('pricing enrollment expiry');
    if (course?.pricing?.automaticEnrollmentEnabled === false) {
      results.push({ courseId: item.courseId.toString(), skipped: true, reason: 'auto_enrollment_disabled' });
      continue;
    }

    if (order.paymentKind === 'installment') {
      results.push(await fulfillInstallmentOrder(order, item, course, actorId));
      continue;
    }

    let enrollment = await CourseEnrollment.findOne({
      courseId: item.courseId,
      studentId: order.studentId,
      deletedAt: null,
    });

    if (enrollment && ['active', 'completed'].includes(enrollment.status)) {
      results.push({
        courseId: item.courseId.toString(),
        enrollmentId: enrollment._id.toString(),
        created: false,
      });
      continue;
    }

    if (enrollment) {
      // Repurchase after expiry/revocation → archive old enrollment so the
      // student starts the course fresh (lesson progress is per-enrollment).
      const from = enrollment.status;
      enrollment.deletedAt = new Date();
      enrollment.pushHistory({
        action: 'status_changed',
        fromStatus: from,
        toStatus: from,
        actorId,
        reason: `Superseded by repurchase — Order ${order.orderNumber}`,
        meta: { orderId: order._id.toString(), orderNumber: order.orderNumber },
      });
      await enrollment.save();
      // Quiz attempts are keyed by student+course (not enrollment) — clear them
      // so quizzes can be retaken from scratch on the new enrollment.
      await QuizAttempt.deleteMany({ studentId: order.studentId, courseId: item.courseId });
      enrollment = null;
    }

    enrollment = new CourseEnrollment({
      courseId: item.courseId,
      studentId: order.studentId,
      status: 'active',
      enrollmentType: source === 'free' ? 'free' : 'purchase',
      source: source === 'free' ? 'free' : 'purchase',
      enrolledAt: new Date(),
      enrolledBy: actorId,
      expiresAt: computeEnrollmentExpiry(course),
    });
    enrollment.pushHistory({
      action: 'created',
      toStatus: 'active',
      actorId,
      reason: `Order ${order.orderNumber}`,
      meta: { orderId: order._id.toString(), orderNumber: order.orderNumber },
    });
    await enrollment.save();
    try {
      await recalculateEnrollmentProgress(enrollment._id, { actorId });
    } catch {
      /* progress optional */
    }
    await invalidateEnrollmentCaches({
      studentId: order.studentId.toString(),
      courseId: item.courseId.toString(),
      enrollmentId: enrollment._id.toString(),
    });
    results.push({
      courseId: item.courseId.toString(),
      enrollmentId: enrollment._id.toString(),
      created: true,
    });
  }
  return results;
}

export async function completePaidOrder(orderId, { paymentId = null, actorId = null } = {}) {
  const order = await Order.findById(orderId);
  if (!order) return null;

  // Never downgrade captured/completed
  if (order.orderStatus === 'completed' && order.fulfillmentStatus === 'fulfilled') {
    return order;
  }

  const fromStatus = order.orderStatus;
  const fromPay = order.paymentStatus;
  order.paymentStatus = 'captured';
  order.orderStatus = 'completed';
  order.completedAt = order.completedAt || new Date();
  if (paymentId) order.gatewayPaymentId = paymentId;

  try {
    await activateEnrollmentsForOrder(order, { actorId, source: 'purchase' });
    order.fulfillmentStatus = 'fulfilled';
  } catch (err) {
    order.fulfillmentStatus = 'failed';
    order.pushHistory({
      action: 'fulfillment_failed',
      actorId,
      source: 'system',
      reason: err.message,
    });
  }

  if (!order.invoiceNumber) {
    try {
      order.invoiceNumber = await allocateInvoiceNumber();
      const inv = await generateInvoicePdf(order);
      order.invoiceStorageKey = inv.storageKey;
      order.invoiceFileName = inv.fileName;
    } catch (err) {
      order.pushHistory({
        action: 'invoice_failed',
        reason: err.message,
        source: 'system',
      });
    }
  }

  await consumeCouponUsage(order._id);

  order.pushHistory({
    action: 'payment_captured_order_completed',
    fromStatus,
    toStatus: order.orderStatus,
    fromPaymentStatus: fromPay,
    toPaymentStatus: order.paymentStatus,
    actorId,
    source: 'system',
  });
  await order.save();
  // Payment confirmed — safe to clear the cart now (deferred from checkout so
  // failed/abandoned payments never lose cart items).
  await clearCartForStudent(order.studentId).catch(() => {});
  await invalidateCommerceCaches({ studentId: order.studentId.toString() });

  setImmediate(async () => {
    try {
      const { emitAppEvent } = await import('../../../services/events/eventBus.service.js');
      const { User } = await import('../../../models/User.js');
      const student = await User.findById(order.studentId).select('email firstName lastName');
      await emitAppEvent('payment.successful', {
        userId: order.studentId,
        email: order.billing?.email || student?.email,
        firstName: student?.firstName,
        lastName: student?.lastName,
        orderId: order._id,
        orderNumber: order.orderNumber,
        amount: order.totalPaise != null ? (order.totalPaise / 100).toFixed(2) : '',
        currency: order.currency || 'INR',
      });
      const firstItem = order.items?.[0];
      await emitAppEvent('enrollment.activated', {
        userId: order.studentId,
        email: order.billing?.email || student?.email,
        firstName: student?.firstName,
        lastName: student?.lastName,
        courseId: firstItem?.courseId,
        courseName: firstItem?.title || firstItem?.courseTitle || '',
        enrollmentId: `order:${order._id}`,
      });
    } catch {
      sendNotificationEmail({
        to: order.billing?.email,
        subject: `Payment confirmed — ${order.orderNumber}`,
        template: 'payment_success',
        idempotencyKey: `payment_success:${order._id}`,
        meta: { orderNumber: order.orderNumber },
      }).catch(() => {});
    }
  });

  return order;
}

export async function fulfillFreeOrder(order, user) {
  order.orderStatus = 'completed';
  order.paymentStatus = 'captured';
  order.completedAt = new Date();
  try {
    await activateEnrollmentsForOrder(order, {
      actorId: user?._id,
      source: 'free',
    });
    order.fulfillmentStatus = 'fulfilled';
  } catch {
    order.fulfillmentStatus = 'failed';
  }
  if (!order.invoiceNumber && order.totalPaise === 0) {
    try {
      order.invoiceNumber = await allocateInvoiceNumber();
      const inv = await generateInvoicePdf(order);
      order.invoiceStorageKey = inv.storageKey;
      order.invoiceFileName = inv.fileName;
    } catch {
      /* optional for free */
    }
  }
  order.pushHistory({
    action: 'free_order_completed',
    toStatus: 'completed',
    toPaymentStatus: 'captured',
    actorId: user?._id,
    source: 'student',
  });
  await order.save();
  await invalidateCommerceCaches({ studentId: order.studentId.toString() });
  await clearCartForStudent(order.studentId).catch(() => {});
  setImmediate(async () => {
    try {
      const { emitAppEvent } = await import('../../../services/events/eventBus.service.js');
      const firstItem = order.items?.[0];
      await emitAppEvent('enrollment.activated', {
        userId: order.studentId,
        email: order.billing?.email || user?.email,
        firstName: user?.firstName,
        lastName: user?.lastName,
        courseId: firstItem?.courseId,
        courseName: firstItem?.title || firstItem?.courseTitle || '',
        enrollmentId: `free:${order._id}`,
      });
    } catch {
      sendNotificationEmail({
        to: order.billing?.email || user?.email,
        subject: `Enrollment confirmed — ${order.orderNumber}`,
        template: 'free_enrollment',
        idempotencyKey: `free_enrollment:${order._id}`,
      }).catch(() => {});
    }
  });
  return order;
}
