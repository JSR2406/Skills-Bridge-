import { NextResponse } from 'next/server';
import { generateTest, parseTestInput, testErrorStatus } from '@/lib/ai/testGeneration';
import { makeTestBurstLimiter, verifyTestAccess } from '@/lib/ai/testAccess';

export const maxDuration = 30;
const allowBurst = makeTestBurstLimiter();

export async function POST(req: Request) {
  const start = performance.now();
  const access = await verifyTestAccess(req.headers.get('authorization'), process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
  if (access.status !== 200) return NextResponse.json({
    error: access.status === 401 ? 'Sign in to generate a practice test.' : 'Sign-in verification is temporarily unavailable.',
  }, { status: access.status });
  let input;
  try { input = parseTestInput(await req.json()); }
  catch { return NextResponse.json({ error: 'Enter a valid subject, topic, difficulty and 1–10 questions.' }, { status: 400 }); }

  if (!allowBurst(access.uid)) return NextResponse.json({ error: 'Too many attempts. Try again in a minute.' },
    { status: 429, headers: { 'Retry-After': '60' } });

  const apiKey = process.env.OPENROUTER_TEST_API_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ error: 'Test generation is not configured.' }, { status: 503 });

  try {
    const result = await generateTest(apiKey, input);
    const latencyMs = Math.round(performance.now() - start);
    console.info('[ai/test]', { model: result.model, latencyMs, questionCount: input.questionCount, coalesced: result.coalesced });
    return NextResponse.json({ ...result, latencyMs });
  } catch (error) {
    const status = testErrorStatus(error);
    console.warn('[ai/test] failed', { status, latencyMs: Math.round(performance.now() - start) });
    const message = status === 504 ? 'Generation timed out. Please try again.' :
      status === 429 ? 'The test generator is busy. Please retry shortly.' :
      'Could not generate a complete test. Please try again.';
    return NextResponse.json({ error: message }, { status });
  }
}
