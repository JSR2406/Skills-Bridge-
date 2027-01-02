import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySettlement } from './fixtures/settlement-contract.mjs';

const intent = Object.freeze({
  bookingId: 'booking-a', studentId:'student-a', slotId:'slot-a',
  providerOrderId:'order-a', amountMinor:25000, currency:'INR',
  state:'reserved', expiresAt:2000,
});
const observed = Object.freeze({
  signatureVerified:true, providerFetched:true, orderId:'order-a',
  bookingId:'booking-a', amountMinor:25000, currency:'INR', paymentId:'payment-a',
  status:'captured',
});
test('a valid captured observation is a transaction candidate only', () => {
  assert.equal(classifySettlement(intent, observed, 'student-a', 1000), 'candidate_for_atomic_settlement');
});
test('actor, order and booking substitutions or amount/currency tampering rejected', () => {
  assert.equal(classifySettlement(intent, observed, 'student-b', 1000), 'reject');
  for (const change of [{orderId:'order-b'}, {bookingId:'booking-b'}, {amountMinor:1}, {currency:'USD'}]) {
    assert.equal(classifySettlement(intent, {...observed, ...change}, 'student-a', 1000), 'reject');
  }
});
test('uncaptured, unverified and unfetched provider results rejected', () => {
  for (const change of [{status:'authorized'}, {signatureVerified:false}, {providerFetched:false}, {paymentId:''}]) {
    assert.equal(classifySettlement(intent, {...observed, ...change}, 'student-a', 1000), 'reject');
  }
});
test('same captured event idempotent; changed payment requires reconciliation', () => {
  const paid={...intent,state:'paid',providerPaymentId:'payment-a'};
  assert.equal(classifySettlement(paid, observed, 'student-a', 1000), 'already_paid');
  assert.equal(classifySettlement(paid, {...observed,paymentId:'payment-b'}, 'student-a', 1000), 'reconcile');
});
test('late capture and released slot do not grant booking', () => {
  assert.equal(classifySettlement(intent, observed, 'student-a', 2000), 'reconcile');
  for (const state of ['expired','released']) {
    assert.equal(classifySettlement({...intent,state}, observed, 'student-a', 1000), 'reconcile');
  }
});
test('missing immutable intent fields or malformed amount fail closed', () => {
  for (const change of [{providerOrderId:''},{slotId:''},{amountMinor:0},{amountMinor:1.5},{expiresAt:NaN}]) {
    assert.equal(classifySettlement({...intent, ...change}, observed, 'student-a', 1000), 'reject');
  }
});
