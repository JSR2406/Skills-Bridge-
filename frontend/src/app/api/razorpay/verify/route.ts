// Paid checkout is intentionally unavailable until a server-owned payment
// intent/reservation and verified settlement flow has been implemented.
// Do not forward client amounts or accept a signature as proof of ownership.
export async function POST(): Promise<Response> {
  return Response.json(
    { verified: false, error: 'Payment verification is temporarily unavailable.', code: 'PAYMENTS_DISABLED' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
