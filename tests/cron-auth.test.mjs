import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GET } from '../frontend/src/app/api/cron/session-reminders/route.ts';

test('cron denies all absent, blank, literal undefined, short or wrong secrets before providers', async () => {
  const prior = process.env.CRON_SECRET;
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('Provider calls forbidden in test'); };
  try {
    for (const [secret, headers] of [
      [undefined, ['', 'Bearer undefined', 'Bearer arbitrary']],
      ['', ['', 'Bearer ', 'Bearer undefined']],
      ['   ', ['', 'Bearer undefined', 'Bearer arbitrary']],
      ['undefined', ['Bearer undefined']],
      ['short', ['Bearer short']],
      ['placeholder-credential-not-a-real-secret-123', ['Bearer placeholder-credential-not-a-real-secret-123']],
      ['fixture-not-a-real-secret-1234567890123456', ['', 'Bearer undefined', 'Bearer wrong', 'Bearer fixture-not-a-real-secret-1234567890123457']],
    ]) {
      if (secret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = secret;
      for (const authorization of headers) {
        const request = new Request('https://example.invalid/cron', { headers: authorization ? { Authorization: authorization } : {} });
        const response = await GET(request);
        assert.equal(response.status, 401);
      }
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (prior === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prior;
  }
});
