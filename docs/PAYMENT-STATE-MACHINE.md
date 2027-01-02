# Paid mentor checkout: blocked until server-owned settlement

**No payment is enabled.** This is a follow-up to draft PR #4. Both Razorpay endpoint functions return HTTP 503, regardless of fake or configured keys. The existing tests run actual endpoint functions and source checks; added contract test is solely a disconnected decision specification, not an implementation. No provider call or live database access.

## Required production architecture

1. Verify Firebase ID token server-side (Admin SDK), deny unapproved role/actor. Derive authenticated student ID on server. Remove admin privilege from mutable user doc (`isAdmin()` presently trusts users.role and owners can change it); use trusted claims/verified admin route. Mentor client auto-approval and role mutation in frontend/src/features/mentors/api.ts, broad doubt/answer/notification writes and aggregate mentor ratings are not yet made secure. Migrate clients before tightening rules; run Firestore emulator ownership tests.
2. Transaction in Firestore: load authorized mentor + current availability slot, canonical fee and INR minor currency; confirm slot still free, create immutable pending reservation/booking with owner, expiresAt, server price and unique intent; reserve slot atomically. No client amount or reservation write. Avoid charging before reservation.
3. Create Razorpay order linked to immutable intent from trusted server; persist provider order ID. Expose order metadata only to owning user. If order creation fails, preserve retryable state or expire; no payment capture/placeholder paid state.
4. On callback verify HMAC in constant time with server secret, authenticated owner + booking + order linkage. For a webhook verify provider signature and retrieve order/payments from trusted provider adapter. Verify exact canonical amount, INR, order ID and status captured; verified event alone does not establish entitlement.
5. Firestore transaction checks slot still reserved and immutable intent identity; unique provider payment ID + order; atomically transition reserved -> paid and finalize booking. Replayed same payment returns existing result; mismatched payment, late capture/expired reservation go to reconcile/refund queue (never confirm a second session). Reconciliation and refunds require trusted operations/explicit review.
6. Expiry worker releases only unpaid expired holds atomically, survives retries/crashes; reconcile captured-but-unconfirmed funds before release or refund. No unchecked client status transitions; log event IDs/status only, never raw payment/PII.

## Reproducible offline check

Node 24, repository root: `node --test tests/payment-safety.test.mjs tests/settlement-contract.test.mjs`. The new GitHub workflow runs this for PRs with no dependency install, provider, or secrets. Contract fixtures verify owner/linkage/amount/currency/capture, idempotent replay, late-capture reconciliation and input denial. They explicitly do NOT test actual signature verification, transaction atomicity, slot concurrency, or Firestore rules execution.

## Mandatory before any payment enablement

- Implement and integrate trusted Firebase Admin auth, canonical slot reservation/intent, provider adapter and reconciliation worker on a separate branch.
- Emulator with separate authenticated student/mentor/admin identities: deny admin role mutation, cross-owner updates/slot hijack/payment writes, approve legitimate student/mentor flows; test double-booking concurrency and retry/expiry race.
- Razorpay test-mode adapter with fixtures + authenticated provider test account only after approval; simulate incorrect amount, order, signature, non-capture, duplicate event, expired hold, worker crash, payment reconciliation/refund review. No charge or funds in CI.
- Test full frontend build and owner booking UI; confirm real checkout remains 503 until all gates pass. Signed-in sandbox deployment and production promotion separately reviewed. Review historical payment records manually with trusted evidence; neither fixture nor legacy status labels establish capture.
