import { describe, expect, it } from 'vitest';
import { V1_CUTOFF, deriveSpace, openRecord, seal, sealRecord } from './crypto';

describe('sync records', () => {
  it('accepts v1 content only from before the cutoff (no rollback by replay)', async () => {
    const { key } = await deriveSpace('C'.repeat(32));
    const blob = await seal(key, 'n:a', { id: 'a', title: 'vieja' });
    expect(await openRecord(key, { key: 'n:a', rev: V1_CUTOFF - 1, deleted: false, blob })).toEqual({
      ok: true,
      data: { id: 'a', title: 'vieja' },
    });
    expect(await openRecord(key, { key: 'n:a', rev: V1_CUTOFF + 1, deleted: false, blob })).toEqual({ ok: false, forged: true });
    const v2 = await sealRecord(key, 'n:a', V1_CUTOFF + 1, { id: 'a' });
    expect(await openRecord(key, { key: 'n:a', rev: V1_CUTOFF + 1, deleted: false, blob: v2 })).toEqual({ ok: true, data: { id: 'a' } });
  });
});
