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
  assert.deepEqual(sanitizeReminders([{ id: 'x', at: '5', repeat: 'hourly' }]), [{ id: 'x', at: 5, repeat: 'none', every: 1, title: '', body: '' }]);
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

test('every N days, weeks, months and years, with bad intervals read as 1', async () => {
  const { nextOccurrence, sanitizeReminders } = await import('../src/schedule.js');
  const t = at('2026-01-31T09:00:00');
  assert.equal(nextOccurrence(t, 'daily', 3), at('2026-02-03T09:00:00'));
  assert.equal(nextOccurrence(t, 'weekly', 2), at('2026-02-14T09:00:00'));
  assert.equal(nextOccurrence(t, 'monthly', 3), at('2026-04-30T09:00:00'));
  assert.equal(nextOccurrence(at('2028-02-29T09:00:00'), 'yearly', 2), at('2030-02-28T09:00:00'));
  for (const every of [undefined, 0, -1, 2.5, 1000, 'x']) {
    assert.equal(sanitizeReminders([{ id: 'x', at: t, repeat: 'daily', every }], t)[0].every, 1);
  }
  assert.equal(sanitizeReminders([{ id: 'x', at: t, repeat: 'weekly', every: 3 }], t)[0].every, 3);
});

test('collectDue rolls an every-N reminder forward in its own steps', async () => {
  const { collectDue } = await import('../src/schedule.js');
  const now = at('2026-12-10T10:00:00');
  const r = { id: 'n', at: at('2026-12-01T09:00:00'), repeat: 'daily', every: 4, title: '', body: '' };
  const { next } = collectDue([r], new Set(), now);
  assert.equal(next[0].at, at('2026-12-13T09:00:00'));
});

test('catching up from the distant past keeps the every-N rhythm', async () => {
  const { collectDue } = await import('../src/schedule.js');
  const now = new Date(2026, 11, 12, 10, 0).getTime();
  const start = new Date(1990, 0, 1, 9, 0);
  for (const [repeat, every] of [['daily', 3], ['weekly', 2], ['monthly', 5], ['yearly', 4]]) {
    const { next } = collectDue([{ id: repeat, at: start.getTime(), repeat, every, title: '', body: '' }], new Set(), now);
    const d = new Date(next[0].at);
    assert.ok(next[0].at > now, repeat);
    assert.equal(d.getHours(), 9, repeat);
    if (repeat === 'daily' || repeat === 'weekly') {
      const days = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1990, 0, 1)) / 86400000);
      assert.equal(days % ((repeat === 'daily' ? 1 : 7) * every), 0, repeat);
    } else if (repeat === 'monthly') {
      assert.equal(((d.getFullYear() - 1990) * 12 + d.getMonth()) % every, 0, repeat);
    } else {
      assert.equal((d.getFullYear() - 1990) % every, 0, repeat);
    }
  }
});

test('monthly on the 31st returns to the 31st after a short month (server)', () => {
  // The device sends the day it was set for; older apps send none: the first date seen counts.
  for (const sent of [{ monthDay: 31 }, {}]) {
    let [r] = sanitizeReminders([{ id: 'm', at: at('2026-01-31T09:00:00'), repeat: 'monthly', ...sent }], at('2026-01-30T00:00:00'));
    const seen = new Set();
    let { next } = collectDue([r], seen, at('2026-01-31T09:00:01'));
    assert.equal(next[0].at, at('2026-02-28T09:00:00'));
    ({ next } = collectDue(next, seen, at('2026-02-28T09:00:01')));
    assert.equal(next[0].at, at('2026-03-31T09:00:00'));
  }
});
