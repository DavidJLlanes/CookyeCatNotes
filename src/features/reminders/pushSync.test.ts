import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'BAECAwQ'; // bytes 4,1,2,3,4
const keyBytes = new Uint8Array([4, 1, 2, 3, 4]);

function fakeSub(endpoint: string, key: Uint8Array) {
  return {
    endpoint,
    options: { applicationServerKey: key.buffer },
    unsubscribe: vi.fn(async () => true),
    toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
  };
}

describe('push reminders bridge', () => {
  let current: ReturnType<typeof fakeSub> | null;
  let subscribed: number;
  let calls: { url: string; method: string; body?: unknown }[];
  let replies: Record<string, number[]>;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_PUSH_API', '/notas-api');
    current = null;
    subscribed = 0;
    calls = [];
    replies = {};
    const pushManager = {
      getSubscription: async () => current,
      subscribe: async () => (current = fakeSub(`https://web.push.apple.com/s${++subscribed}`, keyBytes)),
    };
    vi.stubGlobal('PushManager', function PushManager() {});
    vi.stubGlobal('Notification', { permission: 'granted' });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager }), getRegistration: async () => ({ pushManager }) },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = url.replace('/notas-api', '');
        calls.push({ url: path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (path === '/vapid-public-key') return new Response(KEY);
        const status = replies[path]?.shift() ?? 200;
        return new Response(JSON.stringify(status === 200 ? { ok: true, count: 1 } : { error: 'x' }), { status });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function load() {
    const { useNotes } = await import('@/features/notes/notesStore');
    const mod = await import('./pushSync');
    useNotes.setState({
      hydrated: true,
      notes: {
        n1: {
          id: 'n1', title: 'Llamar', text: 'al médico', trashedAt: null, locked: false,
          reminder: { at: Date.now() + 60_000, repeat: 'none', firedAt: null },
        } as never,
      },
    });
    return mod;
  }

  it('compares the subscription key with the server key', async () => {
    const { keyMismatch, urlBase64ToUint8Array } = await import('./pushSync');
    expect([...urlBase64ToUint8Array(KEY)]).toEqual([...keyBytes]);
    expect(keyMismatch(keyBytes.buffer, keyBytes)).toBe(false);
    expect(keyMismatch(new Uint8Array([9, 9]).buffer, keyBytes)).toBe(true);
    expect(keyMismatch(null, keyBytes)).toBe(false);
  });

  it('subscribes and uploads the pending reminders', async () => {
    const { syncReminders, usePushSync } = await load();
    await syncReminders();
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toBe('/reminders');
    // Only which note and when: the words never reach the server.
    expect((put.body as { reminders: { id: string; title: string; body: string }[] }).reminders).toMatchObject([
      { id: 'n1', title: '', body: '' },
    ]);
    expect(JSON.stringify(put.body)).not.toContain('médico');
    expect(subscribed).toBe(1);
    expect(usePushSync.getState().lastError).toBeNull();
    expect(usePushSync.getState().lastSyncAt).not.toBeNull();
  });

  it('leaves out an id too long for the server instead of losing every reminder', async () => {
    const { pendingReminders } = await load();
    const { useNotes } = await import('@/features/notes/notesStore');
    const long = 'x'.repeat(80);
    useNotes.setState((s) => ({
      notes: {
        ...s.notes,
        [long]: { ...s.notes.n1!, id: long } as never,
      },
    }));
    expect(pendingReminders().map((r) => r.id)).toEqual(['n1']);
  });

  it('replaces a subscription made with an old server key', async () => {
    current = fakeSub('https://web.push.apple.com/old', new Uint8Array([7, 7, 7]));
    const old = current;
    const { syncReminders } = await load();
    await syncReminders();
    expect(old.unsubscribe).toHaveBeenCalled();
    expect((calls.find((c) => c.method === 'PUT')!.body as { subscription: { endpoint: string } }).subscription.endpoint).toBe(
      'https://web.push.apple.com/s1',
    );
  });

  it('resubscribes when the server says the subscription expired', async () => {
    current = fakeSub('https://web.push.apple.com/dead', keyBytes);
    replies['/reminders'] = [410, 200];
    const { syncReminders, usePushSync } = await load();
    await syncReminders();
    const puts = calls.filter((c) => c.method === 'PUT') as { body: { subscription: { endpoint: string } } }[];
    expect(puts.map((p) => p.body.subscription.endpoint)).toEqual([
      'https://web.push.apple.com/dead',
      'https://web.push.apple.com/s1',
    ]);
    expect(usePushSync.getState().lastError).toBeNull();
  });

  it('records server failures for the diagnostics', async () => {
    replies['/reminders'] = [502];
    const { syncReminders, usePushSync } = await load();
    await syncReminders();
    expect(usePushSync.getState().lastError).toMatch(/502/);
  });

  it('does not upload before the notes are loaded (would wipe the server list)', async () => {
    const { useNotes } = await import('@/features/notes/notesStore');
    const { syncReminders } = await import('./pushSync');
    useNotes.setState({ hydrated: false, notes: {} });
    await syncReminders();
    // (The lock's own check of /auth on load is not an upload.)
    expect(calls.filter((c) => c.url !== '/auth')).toEqual([]);
  });

  it('uploads at once when the app is hidden right after a change', async () => {
    vi.useFakeTimers();
    const { startPushSync } = await load();
    const { useNotes } = await import('@/features/notes/notesStore');
    const stop = startPushSync();
    useNotes.setState({ notes: { ...useNotes.getState().notes } , hydrated: true });
    const n1 = useNotes.getState().notes.n1!;
    useNotes.setState({ notes: { n1: { ...n1, reminder: { ...n1.reminder!, at: n1.reminder!.at + 1000 } } } });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.useRealTimers();
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    stop();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });
});
