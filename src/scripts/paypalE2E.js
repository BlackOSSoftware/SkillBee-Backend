/**
 * PayPal Sandbox E2E helper.
 *   node src/scripts/paypalE2E.js setup     → register student, checkout, create PayPal order, print approve URL
 *   node src/scripts/paypalE2E.js capture   → capture approved PayPal order, verify DB
 * State persisted in src/scripts/.paypal-e2e-state.json (gitignored-ish, local only)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATE_FILE = path.join(__dirname, '.paypal-e2e-state.json');
const API = 'http://localhost:5000/api/v1';
const COURSE_ID = '6ae84b3c6724f5e59e796fcd'; // Node.js Backend Mastery (₹4,999 sale)

const phase = process.argv[2] || 'setup';

async function api(method, p, { token, body } = {}) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

function saveState(s) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));
}
function loadState() {
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

if (phase === 'setup') {
  const email = `paypal.e2e.${Date.now()}@skillbee-test.dev`;
  const password = 'TestPass123';

  console.log('1) Registering test student:', email);
  let r = await api('POST', '/auth/register', {
    body: { firstName: 'PayPal', lastName: 'E2E', email, password },
  });
  if (r.status !== 201 && r.status !== 200) {
    console.log('REGISTER FAIL', r.status, JSON.stringify(r.json).slice(0, 400));
    process.exit(1);
  }
  const token = r.json?.data?.accessToken;
  if (!token) {
    console.log('No accessToken in register response, trying login...');
    r = await api('POST', '/auth/login', { body: { email, password } });
  }
  const accessToken = r.json?.data?.accessToken;
  if (!accessToken) {
    console.log('LOGIN FAIL', JSON.stringify(r.json).slice(0, 400));
    process.exit(1);
  }
  console.log('   student registered + token OK');

  console.log('2) Creating checkout order for course', COURSE_ID);
  r = await api('POST', '/student/checkout', {
    token: accessToken,
    body: {
      courseIds: [COURSE_ID],
      billing: {
        fullName: 'PayPal E2E Tester',
        email,
        country: 'United States',
      },
    },
  });
  if (r.status !== 200 && r.status !== 201) {
    console.log('CHECKOUT FAIL', r.status, JSON.stringify(r.json).slice(0, 500));
    process.exit(1);
  }
  const order = r.json?.data?.order || r.json?.data;
  const orderId = order?.id || order?._id || order?.orderId;
  console.log('   order created:', order?.orderNumber || orderId, '| status:', order?.orderStatus, '| total:', order?.totalPaise, order?.currency);
  if (!orderId) {
    console.log('No orderId in response:', JSON.stringify(r.json).slice(0, 500));
    process.exit(1);
  }

  console.log('3) Creating PayPal order');
  r = await api('POST', '/payments/paypal/create-order', {
    token: accessToken,
    body: { orderId },
  });
  if (r.status !== 200 && r.status !== 201) {
    console.log('PAYPAL CREATE FAIL', r.status, JSON.stringify(r.json).slice(0, 500));
    process.exit(1);
  }
  const pp = r.json.data;
  console.log('   paypalOrderId:', pp.paypalOrderId);
  console.log('   amount:', pp.amountMinor, pp.currency);
  console.log('   approveUrl:', pp.approveUrl);

  saveState({ email, password, token: accessToken, orderId, paypalOrderId: pp.paypalOrderId, orderNumber: order?.orderNumber });
  console.log('\n>>> OPEN THIS URL IN BROWSER AND APPROVE WITH SANDBOX BUYER ACCOUNT <<<\n');
  console.log(pp.approveUrl);
  console.log('\nAfter approving, run:  node src/scripts/paypalE2E.js capture');
  process.exit(0);
}

if (phase === 'capture') {
  const s = loadState();
  console.log('Capturing PayPal order', s.paypalOrderId, 'for order', s.orderId);
  const r = await api('POST', '/payments/paypal/capture-order', {
    token: s.token,
    body: { orderId: s.orderId, paypalOrderId: s.paypalOrderId },
  });
  console.log('CAPTURE RESPONSE', r.status, JSON.stringify(r.json, null, 1).slice(0, 1500));
  process.exit(r.status === 200 ? 0 : 1);
}

console.log('Usage: node paypalE2E.js setup|capture');
process.exit(1);
