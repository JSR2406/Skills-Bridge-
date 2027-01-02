// Specification-only reducer. NOT a runtime checkout or payment verification endpoint.
// Caller in future implementation must supply server-derived authenticated actor,
// persisted immutable intent, provider-fetched authenticated observation, and
// trusted server time inside an atomic transaction. Client inputs are not evidence.
export function classifySettlement(intent, observation, actor, now) {
  if (!intent || !observation || !Number.isSafeInteger(now)) return 'reject';
  if (actor !== intent.studentId || !intent.studentId || !intent.bookingId || !intent.slotId) return 'reject';
  if (!Number.isSafeInteger(intent.amountMinor) || intent.amountMinor <= 0 ||
      intent.currency !== 'INR' || !intent.providerOrderId || !Number.isSafeInteger(intent.expiresAt)) return 'reject';
  // Adapter must establish these separately by authenticating a provider webhook
  // or binding checkout signature and fetching order/payment over provider API.
  if (observation.signatureVerified !== true ||
      observation.providerFetched !== true ||
      observation.orderId !== intent.providerOrderId ||
      observation.bookingId !== intent.bookingId ||
      observation.amountMinor !== intent.amountMinor ||
      observation.currency !== intent.currency ||
      observation.status !== 'captured' || !observation.paymentId) return 'reject';
  if (intent.state === 'paid') {
    return intent.providerPaymentId === observation.paymentId ? 'already_paid' : 'reconcile';
  }
  // Captured funds for an expired/released reservation must be reconciled;
  // never silently grant a second slot or drop the event.
  if (intent.state === 'expired' || intent.state === 'released' || now >= intent.expiresAt) return 'reconcile';
  return intent.state === 'reserved' ? 'candidate_for_atomic_settlement' : 'reject';
}
