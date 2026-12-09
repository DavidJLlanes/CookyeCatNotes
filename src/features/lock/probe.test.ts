import { beforeAll, describe, expect, it, vi } from 'vitest';

let reply: () => Promise<Response>;
let m: typeof import('./serverAuth');

beforeAll(async () => {
  vi.stubEnv('VITE_PUSH_API', 'https://example.test/notas-api');
  globalThis.fetch = (() => reply()) as typeof fetch;
  m = await import('./serverAuth');
});

const json = (body: unknown, status = 200) =>
  async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('why a fresh browser cannot reach the server', () => {
  it('reads a clear answer', async () => {
    reply = json({ configured: true, salt: 'c2FsdA==' });
    expect(await m.probeOnce(1000)).toEqual({ configured: true, salt: 'c2FsdA==' });
  });
  it('a server that lost its password says so', async () => {
    reply = json({ configured: false, lost: true });
    expect(await m.probeOnce(1000)).toEqual({ configured: false, lost: true });
  });
  it('proxy error while the service restarts → down', async () => {
    reply = async () => new Response('<h1>502</h1>', { status: 502 });
    expect(await m.probeOnce(1000)).toBe('down');
  });
  it('no password API (server not updated) → old', async () => {
    reply = json({ error: 'not found' }, 404);
    expect(await m.probeOnce(1000)).toBe('old');
    expect(m.probeDetail()).toContain('HTTP 404');
    expect(m.probeDetail()).toContain('not found');
    reply = json({ ok: true });
    expect(await m.probeOnce(1000)).toBe('old');
  });
  it('nginx 404 page (route missing) → route', async () => {
    reply = async () => new Response('<html><center>nginx/1.24.0 (Ubuntu)</center></html>', { status: 404, headers: { 'Content-Type': 'text/html' } });
    expect(await m.probeOnce(1000)).toBe('route');
  });
  it('the web page instead of the service → route', async () => {
    reply = async () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    expect(await m.probeOnce(1000)).toBe('route');
  });
  it('no network → network', async () => {
    reply = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await m.probeOnce(1000)).toBe('network');
  });
  it('a fresh browser waits for a service that is coming back after an update', async () => {
    let n = 0;
    reply = async () => (n++ < 1 ? new Response('', { status: 503 }) : new Response(JSON.stringify({ configured: true, salt: 'c2FsdA==' })));
    expect(await m.probe(true)).toEqual({ configured: true, salt: 'c2FsdA==' });
    expect(m.probeProblem()).toBeNull();
  });
  it('remembers the reason when it gives up', async () => {
    reply = json({}, 404);
    expect(await m.probe(true)).toBeNull();
    expect(m.probeProblem()).toBe('old');
  });
});
