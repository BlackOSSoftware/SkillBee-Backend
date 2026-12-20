import { Order } from '../../../models/Order.js';
import { User } from '../../../models/User.js';

const BILLING_KEYS = [
  'fullName',
  'email',
  'phone',
  'addressLine1',
  'addressLine2',
  'city',
  'state',
  'postalCode',
  'country',
  'gstin',
];

function pickBilling(source) {
  if (!source || typeof source !== 'object') return null;
  const out = {};
  for (const key of BILLING_KEYS) {
    const value = source[key];
    out[key] = typeof value === 'string' ? value.trim() : '';
  }
  return out;
}

/**
 * Billing details to prefill checkout: the student's saved profile, else the
 * billing from their most recent order (covers students who checked out before
 * profiles were saved), else null.
 */
export async function getBillingProfile(req) {
  const user = await User.findById(req.user._id).select('savedBilling').lean();
  if (user?.savedBilling) return pickBilling(user.savedBilling);

  const lastOrder = await Order.findOne({ studentId: req.user._id })
    .sort({ createdAt: -1 })
    .select('billing')
    .lean();
  return lastOrder?.billing ? pickBilling(lastOrder.billing) : null;
}

export async function saveBillingProfile(req, input) {
  const billing = pickBilling(input);
  await User.updateOne({ _id: req.user._id }, { $set: { savedBilling: billing } });
  return billing;
}
