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
