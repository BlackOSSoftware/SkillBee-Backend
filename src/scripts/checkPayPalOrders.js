import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { CourseEnrollment } from '../models/CourseEnrollment.js';

await connectDatabase();

const payments = await Payment.find({ provider: 'paypal' })
  .sort({ createdAt: -1 })
  .limit(10)
  .select('orderId providerOrderId providerPaymentId paymentStatus amountPaise currency paymentMethod capturedAt createdAt')
  .lean();
console.log('=== Recent PayPal payments ===');
console.log(JSON.stringify(payments, null, 1));

const orders = await Order.find({ paymentGateway: 'paypal' })
  .sort({ createdAt: -1 })
  .limit(10)
  .select('orderNumber studentId orderStatus paymentStatus paymentGateway gatewayOrderId paymentAmountMinor paymentCurrency totalPaise createdAt')
  .lean();
console.log('=== Recent PayPal orders ===');
console.log(JSON.stringify(orders, null, 1));

if (orders.length) {
  const ids = orders.map((o) => o._id);
  const enrollments = await CourseEnrollment.find({ orderId: { $in: ids } })
    .select('orderId studentId courseId status createdAt')
    .lean();
  console.log('=== Enrollments for those orders ===');
  console.log(JSON.stringify(enrollments, null, 1));
}

await disconnectDatabase();
process.exit(0);
