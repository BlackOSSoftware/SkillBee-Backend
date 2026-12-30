import { Course } from '../../../models/Course.js';
import { CourseEnrollment } from '../../../models/CourseEnrollment.js';
import { Order } from '../../../models/Order.js';
import { AppError } from '../../../utils/AppError.js';
import { invalidateCommerceCaches } from '../../../services/cache/invalidation.service.js';
import { allocateOrderNumber } from './orderNumber.service.js';
import { getBillingProfile } from './billingProfile.service.js';

/**
 * Partial-payment (installment) helpers.
 *
 * A course opts in via `pricing.partialPayment = { enabled, installments }`.
 * The student pays the order total in N equal parts (last part absorbs the
 * remainder — no decimal paise). Each paid part raises
 * `enrollment.paymentPlan.paidShare`, which unlocks that fraction of the
 * course lessons (see enrollmentAccess.service.js).
 */

export function getInstallmentConfig(course) {
  const pp = course?.pricing?.partialPayment;
  if (!pp?.enabled) return null;
  const count = Math.min(12, Math.max(2, Number(pp.installments) || 2));
  return { count };
}

/** Split `totalPaise` into `count` integer parts; last part takes the remainder. */
export function computeInstallmentSchedule(totalPaise, count) {
  const total = Math.max(0, Math.round(Number(totalPaise) || 0));
  const n = Math.min(12, Math.max(2, Math.round(Number(count) || 2)));
  const base = Math.floor(total / n);
  const schedule = Array.from({ length: n }, () => base);
  schedule[n - 1] = total - base * (n - 1);
  return schedule;
}

export function paidShareOfPlan(plan) {
  if (!plan || plan.type !== 'installments' || !(plan.totalPaise > 0)) return 1;
  return Math.min(1, (plan.paidPaise || 0) / plan.totalPaise);
}

function buildInstallmentItemSnapshot(course, planTotalPaise) {
  const pricing = course.pricing || {};
  const currency = pricing.currency || 'INR';
  return {
    courseId: course._id,
    courseNameSnapshot: course.title,
    courseSlugSnapshot: course.slug,
    courseThumbnailSnapshot: course.thumbnail || null,
    regularPriceSnapshot: Number(pricing.regularPrice) || 0,
    salePriceSnapshot: pricing.salePrice ?? null,
    finalPriceMajor: Number((planTotalPaise / 100).toFixed(2)),
    finalPricePaise: planTotalPaise,
    currency,
    discountPaise: 0,
    taxPaise: 0,
    taxIncludedPaise: 0,
    itemTotalPaise: planTotalPaise,
  };
}

/**
 * Create (or reuse) a pending Order for the next installment — or for the
 * full remaining balance when `mode === 'full'`. The student then pays via
 * the normal /payments/razorpay|paypal flow; fulfillment updates the plan.
 */
export async function createInstallmentPaymentOrder(req, enrollmentId, mode = 'next') {
  const enrollment = await CourseEnrollment.findOne({
    _id: enrollmentId,
    studentId: req.user._id,
    deletedAt: null,
  });
  if (!enrollment) throw new AppError('Enrollment not found', 404, 'ENROLLMENT_NOT_FOUND');

  const plan = enrollment.paymentPlan;
  if (!plan || plan.type !== 'installments' || !(plan.totalPaise > 0)) {
    throw new AppError('This enrollment has no installment plan', 400, 'NO_INSTALLMENT_PLAN');
  }
  const paidPaise = plan.paidPaise || 0;
  if (paidPaise >= plan.totalPaise) {
    throw new AppError('Installment plan is already fully paid', 409, 'PLAN_ALREADY_PAID');
  }

  let amountPaise;
  let installmentIndex = null;
  if (mode === 'full') {
    amountPaise = plan.totalPaise - paidPaise;
  } else {
    const next = (plan.installments || []).find((i) => i.status !== 'paid');
    if (!next) {
      throw new AppError('No pending installment found', 409, 'NO_PENDING_INSTALLMENT');
    }
    amountPaise = next.amountPaise;
    installmentIndex = next.index;
  }
  if (!(amountPaise > 0)) {
    throw new AppError('Nothing left to pay', 400, 'NOTHING_TO_PAY');
  }

  // Reuse an existing unpaid order for the same target so retries don't
  // create duplicate payable orders.
  const pendingFilter = {
    enrollmentId: enrollment._id,
    studentId: req.user._id,
    deletedAt: null,
    paymentKind: 'installment',
    paymentStatus: { $in: ['pending', 'authorized'] },
    orderStatus: { $in: ['pending', 'processing'] },
    installmentIndex: installmentIndex ?? null,
  };
  const existing = await Order.findOne(pendingFilter).sort({ createdAt: -1 });
  if (existing) {
    return { order: existing.toSafeObject(), requiresPayment: true, reused: true };
  }

  const course = await Course.findById(enrollment.courseId)
    .select('title slug thumbnail pricing')
    .lean();
  if (!course) throw new AppError('Course not found', 404, 'COURSE_NOT_FOUND');

  let billing = {};
  try {
    billing = (await getBillingProfile(req)) || {};
  } catch {
    billing = {};
  }

  const currency = course.pricing?.currency || 'INR';
  const orderNumber = await allocateOrderNumber();
  const order = new Order({
    orderNumber,
    studentId: req.user._id,
    items: [buildInstallmentItemSnapshot(course, plan.totalPaise)],
    billing: {
      fullName: billing.fullName || `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim(),
      email: billing.email || req.user.email || '',
      phone: billing.phone || req.user.phone || '',
      addressLine1: billing.addressLine1 || '',
      addressLine2: billing.addressLine2 || '',
      city: billing.city || '',
      state: billing.state || '',
      postalCode: billing.postalCode || '',
      country: billing.country || 'IN',
      gstin: billing.gstin || '',
    },
    subtotalPaise: amountPaise,
    discountPaise: 0,
    taxPaise: 0,
    totalPaise: amountPaise,
    currency,
    orderStatus: 'pending',
    paymentStatus: 'pending',
    paymentGateway: 'none',
    paymentKind: 'installment',
    enrollmentId: enrollment._id,
    installmentIndex,
    installmentCount: (plan.installments || []).length || null,
    planTotalPaise: plan.totalPaise,
  });
  order.pushHistory({
    action: 'installment_order_created',
    toStatus: 'pending',
    actorId: req.user._id,
    source: 'student',
    meta: {
      enrollmentId: enrollment._id.toString(),
      installmentIndex,
      mode,
      amountPaise,
      planTotalPaise: plan.totalPaise,
    },
  });
  await order.save();
  await invalidateCommerceCaches({ studentId: req.user._id.toString() });

  return { order: order.toSafeObject(), requiresPayment: true };
}
