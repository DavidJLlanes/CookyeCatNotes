import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectDue, MAX_REMINDERS, sanitizeReminders } from '../src/schedule.js';

// As on the VPS (config.js): the DST night of these tests only exists there.
process.env.TZ = 'Europe/Madrid';

const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

test('with more reminders than it keeps, the server keeps the soonest and says how many it left out', () => {
  const now = at(2026, 12, 23, 12);
  const far = Array.from({ length: MAX_REMINDERS }, (_, i) => ({ id: `n${i}`, at: now + (1000 + i) * 3600_000 }));
  const near = [{ id: 'ag:soon', at: now + 3600_000 }];
  const out = {};
  const kept = sanitizeReminders([...far, ...near], now, out);
  assert.equal(kept.length, MAX_REMINDERS);
  assert.equal(out.dropped, 1);
  assert.ok(kept.some((r) => r.id === 'ag:soon'));
  assert.ok(!kept.some((r) => r.id === `n${MAX_REMINDERS - 1}`));
});

test('a daily reminder at 2:30 goes back to 2:30 after the March DST night', () => {
  const [r] = sanitizeReminders([{ id: 'x', at: at(2026, 3, 29, 3, 30), repeat: 'daily', minute: 150 }], at(2026, 3, 28, 0));
  assert.equal(r.minute, 150);
  const { next } = collectDue([r], new Set(), at(2026, 3, 29, 3, 31));
  assert.equal(next[0].at, at(2026, 3, 30, 2, 30));
});

test('a reminder from an older app keeps the time it already had', () => {
  const { next } = collectDue([{ id: 'x', at: at(2026, 6, 1, 9, 15), repeat: 'daily', every: 1 }], new Set(), at(2026, 6, 1, 9, 16));
  assert.equal(next[0].at, at(2026, 6, 2, 9, 15));
  assert.equal(next[0].minute, 555);
});
