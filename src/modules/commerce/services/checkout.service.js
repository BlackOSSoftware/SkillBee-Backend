import { env } from '../../../config/env.js';
import { Order } from '../../../models/Order.js';
import { AppError } from '../../../utils/AppError.js';
import { sumMinor } from '../../../utils/money.js';
import { invalidateCommerceCaches } from '../../../services/cache/invalidation.service.js';
import {
  assertNotAlreadyEnrolled,
  buildOrderItemSnapshot,
  loadPurchasableCourses,
} from './pricing.service.js';
import {
  validateAndApplyCoupon,
  reserveCouponUsage,
  consumeCouponUsage,
} from './coupon.service.js';
import { allocateOrderNumber } from './orderNumber.service.js';
import { getCartCourseIds } from './cart.service.js';
import { fulfillFreeOrder } from './fulfillment.service.js';
import { eligibleSubtotalPaise } from './discount.engine.js';
import { saveBillingProfile } from './billingProfile.service.js';
import { computeInstallmentSchedule, getInstallmentConfig } from './installment.service.js';

/**
 * Create pending order from courseIds or cart. Prices always from MongoDB.
 */
export async function checkout(req, input) {
  for (const forbidden of [
    'totalAmount',
    'subtotal',
    'discountAmount',
    'taxAmount',
    'prices',
    'finalPrice',
  ]) {
    if (input[forbidden] !== undefined) {
      throw new AppError(`Field ${forbidden} is not accepted`, 400, 'TRUST_VIOLATION');
    }
  }

  let courseIds = (input.courseIds || []).map(String);
  if (input.useCart) {
    courseIds = await getCartCourseIds(req.user._id);
  }
  courseIds = [...new Set(courseIds)];
  if (!courseIds.length) {
    throw new AppError('No courses selected for checkout', 400, 'EMPTY_CHECKOUT');
  }

  for (const id of courseIds) {
    await assertNotAlreadyEnrolled(req.user._id, id);
  }

  const courses = await loadPurchasableCourses(courseIds);
  const items = courses.map((c) => buildOrderItemSnapshot(c));
  const subtotalPaise = sumMinor(items.map((i) => i.finalPricePaise));
  const taxPaise = sumMinor(items.map((i) => i.taxPaise));
  const origTaxIncluded = items.map((i) => i.taxIncludedPaise || 0);
  const currency = items[0]?.currency || env.PAYMENT_CURRENCY || 'INR';

  const couponResult = await validateAndApplyCoupon({
    code: input.couponCode,
    studentId: req.user._id,
    items,
    subtotalPaise,
    currency,
  });

  // Distribute discount only across eligible items when coupon is course-scoped
  let remainingDiscount = couponResult.discountPaise;
  if (remainingDiscount > 0 && couponResult.coupon) {
    const applicability = couponResult.coupon.resolvedApplicability();
    const applicableIds = couponResult.coupon.resolvedApplicableCourses().map(String);
    const eligible = eligibleSubtotalPaise(items, {
      applicability,
      applicableCourseIds: applicableIds,
    });
    for (let i = 0; i < items.length; i += 1) {
      const isEligible =
        applicability !== 'selected_courses' ||
        !applicableIds.length ||
        applicableIds.includes(String(items[i].courseId));
      if (!isEligible || eligible <= 0) {
        items[i].discountPaise = 0;
        items[i].itemTotalPaise = items[i].finalPricePaise + items[i].taxPaise;
        continue;
      }
      const share =
        i === items.length - 1 || remainingDiscount <= 0
          ? remainingDiscount
          : Math.floor((items[i].finalPricePaise * couponResult.discountPaise) / eligible);
      const applied = Math.min(share, remainingDiscount, items[i].finalPricePaise);
      items[i].discountPaise = applied;
      items[i].itemTotalPaise = Math.max(
        0,
        items[i].finalPricePaise - applied + items[i].taxPaise
      );
      remainingDiscount -= applied;
    }
    // Assign leftover paise to last eligible item
    if (remainingDiscount > 0) {
      for (let i = items.length - 1; i >= 0 && remainingDiscount > 0; i -= 1) {
        const room = items[i].finalPricePaise - (items[i].discountPaise || 0);
        if (room <= 0) continue;
        const add = Math.min(room, remainingDiscount);
        items[i].discountPaise += add;
        items[i].itemTotalPaise = Math.max(
          0,
          items[i].finalPricePaise - items[i].discountPaise + items[i].taxPaise
        );
        remainingDiscount -= add;
      }
    }
  }

  // Embedded tax in inclusive prices shrinks proportionally with discounts.
  // Computed once from original values to avoid double-reduction.
  let taxIncludedPaise = 0;
  for (let i = 0; i < items.length; i += 1) {
    const orig = origTaxIncluded[i] || 0;
    const payable = Math.max(0, items[i].finalPricePaise - (items[i].discountPaise || 0));
    items[i].taxIncludedPaise =
      orig > 0 && items[i].finalPricePaise > 0
        ? Math.round((orig * payable) / items[i].finalPricePaise)
        : orig;
    taxIncludedPaise += items[i].taxIncludedPaise;
  }

  const discountPaise = couponResult.discountPaise;
  const planTotalPaise = Math.max(0, subtotalPaise - discountPaise + taxPaise);

  // Partial payment: only for single-course checkouts on courses that opted in.
  // Coupon discount is applied to the total first, then the final amount is
  // split into equal integer parts (last part takes the remainder).
  let installmentSchedule = null;
  let chargeablePaise = planTotalPaise;
  if (input.paymentOption === 'installments') {
    if (courseIds.length !== 1) {
      throw new AppError(
        'Installments are only available for single-course checkout',
        400,
        'INSTALLMENTS_SINGLE_COURSE'
      );
    }
    const cfg = getInstallmentConfig(courses[0]);
    if (!cfg) {
      throw new AppError(
        'Partial payment is not enabled for this course',
        400,
        'INSTALLMENTS_NOT_ENABLED'
      );
    }
    installmentSchedule = computeInstallmentSchedule(planTotalPaise, cfg.count);
    chargeablePaise = installmentSchedule[0];
  }

  const orderNumber = await allocateOrderNumber();
  const billing = {
    fullName:
      input.billing?.fullName ||
      `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim(),
    email: input.billing?.email || req.user.email,
    phone: input.billing?.phone || req.user.phone || '',
    addressLine1: input.billing?.addressLine1 || '',
    addressLine2: input.billing?.addressLine2 || '',
    city: input.billing?.city || '',
    state: input.billing?.state || '',
    postalCode: input.billing?.postalCode || '',
    country: input.billing?.country || 'IN',
    gstin: input.billing?.gstin || '',
  };
  try {
    await saveBillingProfile(req, billing);
  } catch {
    /* prefill is a convenience — never block checkout on it */
  }

  const order = new Order({
    orderNumber,
    studentId: req.user._id,
    items,
    billing,
    subtotalPaise,
    discountPaise,
    taxPaise,
    taxIncludedPaise,
    totalPaise: chargeablePaise,
    currency,
    orderStatus: 'pending',
    paymentStatus: chargeablePaise === 0 ? 'captured' : 'pending',
    paymentGateway: 'none',
    paymentKind: installmentSchedule ? 'installment' : 'full',
    installmentIndex: installmentSchedule ? 1 : null,
    installmentCount: installmentSchedule ? installmentSchedule.length : null,
    planTotalPaise: installmentSchedule ? planTotalPaise : null,
    installmentSchedule,
    couponId: couponResult.coupon?._id || null,
    couponSnapshot: couponResult.snapshot,
  });
  order.pushHistory({
    action: 'order_created',
    toStatus: 'pending',
    toPaymentStatus: order.paymentStatus,
    actorId: req.user._id,
    source: 'student',
    meta: {
      ...(couponResult.coupon
        ? { couponCode: couponResult.coupon.code, discountPaise }
        : {}),
      ...(installmentSchedule
        ? {
            paymentOption: 'installments',
            installmentIndex: 1,
            installmentCount: installmentSchedule.length,
            planTotalPaise,
            chargeablePaise,
          }
        : {}),
    },
  });
  await order.save();

  if (couponResult.coupon) {
    await reserveCouponUsage({
      coupon: couponResult.coupon,
      studentId: req.user._id,
      orderId: order._id,
      discountPaise,
      currency,
    });
  }

  // Cart is cleared on successful fulfillment (completePaidOrder/fulfillFreeOrder),
  // not here — a failed/abandoned payment must not lose the student's cart.

  await invalidateCommerceCaches({ studentId: req.user._id.toString() });

  // Free / 100% discount → fulfill immediately (no gateway)
  if (chargeablePaise === 0) {
    await fulfillFreeOrder(order, req.user);
    await consumeCouponUsage(order._id);
    const refreshed = await Order.findById(order._id);
    return {
      order: refreshed.toSafeObject(),
      requiresPayment: false,
      message: 'Free enrollment activated',
    };
  }

  return {
    order: order.toSafeObject(),
    requiresPayment: true,
    message: 'Pending order created — continue with payment',
  };
}
