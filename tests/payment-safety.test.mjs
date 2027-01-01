import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { POST as create } from '../frontend/src/app/api/razorpay/create-order/route.ts';
import { POST as verify } from '../frontend/src/app/api/razorpay/verify/route.ts';

const request = (body, token = '') => new Request('https://example.invalid/api/razorpay', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: token },
  body: JSON.stringify(body),
});

test('new orders fail closed for absent, bogus and apparent signed-in clients', async () => {
  for (const [body, token] of [
    [{}, ''],
    [{ amount: -1, currency: 'INR' }, 'Bearer synthetic'],
    [{ amount: 1, currency: 'USD', mentorId: 'someone-else', slotId: 'fake' }, 'Bearer synthetic'],
    [{ amount: 500, slotId: 'synthetic-slot' }, 'Bearer synthetic'],
  ]) {
    const result = await create(request(body, token));
    assert.equal(result.status, 503);
    const data = await result.json();
    assert.equal(data.code, 'PAYMENTS_DISABLED');
    assert.equal(data.order, undefined);
  }
});

test('forged and replayed signatures never report successful payment', async () => {
  const payload = { razorpay_order_id: 'order_synthetic', razorpay_payment_id: 'pay_synthetic', razorpay_signature: '0'.repeat(64) };
  for (const token of ['', 'Bearer synthetic', 'Bearer someone-else']) {
    const result = await verify(request(payload, token));
    assert.equal(result.status, 503);
    assert.equal((await result.json()).verified, false);
  }
});

test('missing or apparent configured provider keys cannot enable the disabled routes', async () => {
  const priorId = process.env.RAZORPAY_KEY_ID;
  const priorSecret = process.env.RAZORPAY_KEY_SECRET;
  try {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    assert.equal((await create()).status, 503);
    assert.equal((await verify()).status, 503);
    process.env.RAZORPAY_KEY_ID = 'rzp_test_synthetic';
    process.env.RAZORPAY_KEY_SECRET = 'not-a-real-secret';
    assert.equal((await create()).status, 503);
    assert.equal((await verify()).status, 503);
  } finally {
    for (const [key, value] of [['RAZORPAY_KEY_ID', priorId], ['RAZORPAY_KEY_SECRET', priorSecret]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('client checkout is visibly unavailable and direct paid writes are removed', async () => {
  const page = await read('../frontend/src/app/(app)/mentors/[id]/page.tsx');
  const api = await read('../frontend/src/features/mentors/api.ts');
  assert.match(page, /Checkout unavailable/);
  assert.doesNotMatch(page, /checkout\.razorpay\.com|razorpay\/create-order|bookSlotTransaction|confirmBookingPayment/);
  assert.doesNotMatch(api, /bookSlotTransaction|confirmBookingPayment|paymentStatus:\s*'paid'/);
});

test('Firestore rules source contains explicit client booking denial and immutable settlement fields', async () => {
  // Source regression only; not Firestore emulator execution.
  const rules = await read('../backend/config/firestore.rules');
  const bookings = rules.split('match /bookings/')[1].split('// Real-time Chat')[0];
  assert.match(bookings, /allow create, delete: if false;/);
  assert.match(bookings, /resource\.data\.studentId == request\.auth\.uid/);
  assert.match(bookings, /affectedKeys\(\)\.hasOnly\(\['ratingSubmitted'\]\)/);
  assert.doesNotMatch(bookings, /allow write:/);
  const slots = rules.split('match /mentorSlots/')[1].split('match /bookings/')[0];
  assert.match(slots, /fee is int/);
  assert.match(slots, /fee > 0/);
  assert.match(slots, /resource\.data\.mentorId == request\.auth\.uid/);
  assert.match(slots, /isBooked == false/);
  assert.match(slots, /affectedKeys\(\)\.hasOnly\(\['meetingLink'\]\)/);
  assert.doesNotMatch(slots, /allow write:|hasOnly\(\['isBooked'\]\)/);
});

test('seeded demo history is not treated as paid and historical claims are marked unverified', async () => {
  const seed = await read('../backend/scripts/seed/seedMentorData.ts');
  const card = await read('../frontend/src/features/mentors/components/SessionCard.tsx');
  assert.match(seed, /demo: true,\s*paymentStatus: 'pending'/);
  assert.doesNotMatch(seed, /paymentStatus: 'paid'/);
  assert.match(card, /Demo session \(no payment\)/);
  assert.match(card, /Legacy payment \(unverified\)/);
});
