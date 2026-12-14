type Decision = { status: 200; uid: string } | { status: 401 | 503 };

export async function verifyTestAccess(
  authorization: string | null,
  apiKey: string | undefined,
  lookup: typeof fetch = fetch,
): Promise<Decision> {
  const token = authorization?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
  if (!token || token.length > 8192) return { status: 401 };
  if (!apiKey?.trim()) return { status: 503 };
  try {
    const url = new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
    url.searchParams.set('key', apiKey.trim());
    const response = await lookup(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(3500),
      cache: 'no-store', redirect: 'error',
    });
    if (response.status === 400 || response.status === 401) return { status: 401 };
    if (!response.ok) return { status: 503 };
    const data = await response.json();
    const account = data?.users?.[0];
    if (data?.users?.length !== 1 || typeof account?.localId !== 'string' || !account.localId || account.disabled) {
      return { status: 401 };
    }
    return { status: 200, uid: account.localId };
  } catch { return { status: 503 }; }
}

// Warm-instance protection only. A shared deployment limit is still needed.
export function makeTestBurstLimiter() {
  const windows = new Map<string, { expires: number; count: number }>();
  return (uid: string, now = Date.now()): boolean => {
    let entry = windows.get(uid);
    if (!entry || entry.expires <= now) {
      if (windows.size >= 4096) {
        for (const [key, value] of windows) if (value.expires <= now) windows.delete(key);
        if (windows.size >= 4096) return false;
      }
      entry = { expires: now + 60_000, count: 0 };
      windows.set(uid, entry);
    }
    return ++entry.count <= 6;
  };
}
