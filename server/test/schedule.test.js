import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectDue, nextOccurrence, sanitizeReminders } from '../src/schedule.js';

const at = (s) => new Date(s).getTime();

test('monthly rolls to the last valid day; yearly handles leap days', () => {
  assert.equal(nextOccurrence(at('2026-01-31T09:00:00'), 'monthly'), at('2026-02-28T09:00:00'));
  assert.equal(nextOccurrence(at('2028-02-29T09:00:00'), 'yearly'), at('2029-02-28T09:00:00'));
});

test('collectDue sends once, rolls repeats past now and drops one-shots', () => {
  const now = at('2026-12-10T10:00:00');
  const sent = new Set();
  const reminders = [
    { id: 'a', at: at('2026-12-10T09:59:00'), repeat: 'none', title: 'A', body: '' },
    { id: 'b', at: at('2026-12-10T09:00:00'), repeat: 'daily', title: 'B', body: '' },
    { id: 'c', at: at('2026-12-11T09:00:00'), repeat: 'none', title: 'C', body: '' },
    { id: 'd', at: at('2026-12-01T09:00:00'), repeat: 'none', title: 'stale', body: '' },
  ];
  const { toSend, next } = collectDue(reminders, sent, now);
  assert.deepEqual(toSend.map((r) => r.id), ['a', 'b']);
  assert.deepEqual(next.map((r) => [r.id, r.at]), [['b', at('2026-12-11T09:00:00')], ['c', at('2026-12-11T09:00:00')]]);
  // A client re-syncing an already-sent occurrence must not trigger it again.
  toSend.forEach((r) => sent.add(r.key));
  assert.equal(collectDue([reminders[0]], sent, now).toSend.length, 0);
});

test('sanitizeReminders validates input', () => {
  assert.throws(() => sanitizeReminders([{ id: '', at: 1 }]));
  assert.deepEqual(sanitizeReminders([{ id: 'x', at: '5', repeat: 'hourly' }]), [{ id: 'x', at: 5, repeat: 'none', title: '', body: '' }]);
});

test('a repeating reminder from the distant past is caught up in one jump, keeping day and time', async () => {
  const { collectDue, sanitizeReminders } = await import('../src/schedule.js');
  const now = new Date(2026, 11, 12, 10, 0).getTime();
  const old = new Date(-9000, 0, 5, 9, 30).getTime();
  const t0 = Date.now();
  const cases = ['daily', 'weekly', 'monthly', 'yearly'].map((repeat) => ({ id: repeat, at: old, repeat, title: '', body: '' }));
  const { next } = collectDue(cases, new Set(), now);
  assert.ok(Date.now() - t0 < 200, 'no long loop');
  for (const r of next) {
    const d = new Date(r.at);
    assert.ok(r.at > now && r.at - now <= 366 * 24 * 3600 * 1000, r.id);
    assert.equal(d.getHours() * 60 + d.getMinutes(), 9 * 60 + 30, r.id);
  }
  assert.equal(new Date(next.find((r) => r.id === 'weekly').at).getDay(), new Date(old).getDay());
  assert.equal(new Date(next.find((r) => r.id === 'monthly').at).getDate(), 5);
  assert.throws(() => sanitizeReminders([{ id: 'x', at: 1e300 }], now), { status: 400 });
  assert.ok(sanitizeReminders([{ id: 'x', at: old, repeat: 'daily' }], now)[0].at > now - 400 * 24 * 3600 * 1000);
});
