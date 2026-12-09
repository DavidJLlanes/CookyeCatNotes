import { describe, expect, it } from 'vitest';
import { autoLockDue, staysOpen, type OpenFacts } from './lockStore';

const base: OpenFacts = { session: true, local: 'on', activeAt: 0, lockAfterMin: -1, now: 10 ** 12 };

describe('stays signed in', () => {
  it('a saved session opens straight away, whatever happened since (reload, new tab, update, server down)', () => {
    expect(staysOpen(base)).toBe(true);
    expect(staysOpen({ ...base, activeAt: 0, local: 'unset' })).toBe(true);
  });
  it('«Nunca» never auto-locks', () => {
    expect(autoLockDue({ ...base, activeAt: 1 })).toBe(false);
  });
  it('an auto-lock time the person chose still applies', () => {
    const f = { ...base, lockAfterMin: 5, activeAt: base.now - 6 * 60_000 };
    expect(autoLockDue(f)).toBe(true);
    expect(staysOpen(f)).toBe(false);
    expect(staysOpen({ ...f, activeAt: base.now - 60_000 })).toBe(true);
  });
  it('without a session, only an old local-only unlock keeps it open', () => {
    expect(staysOpen({ ...base, session: false })).toBe(false);
    expect(staysOpen({ ...base, session: false, activeAt: 5 })).toBe(true);
  });
});
