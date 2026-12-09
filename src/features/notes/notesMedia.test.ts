import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AssetPart, Photo } from '@/core/media';
import { NotesDatabase } from '@/data/db';
import { DexieNotesRepository } from '@/data/repository';
import { useNotes } from './notesStore';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean | Promise<boolean>, ms = 3000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('timeout');
    await wait(20);
  }
}

const db = new NotesDatabase('media-' + crypto.randomUUID());
const repo = new DexieNotesRepository(db);
let disconnect: () => void;
beforeAll(async () => {
  disconnect = useNotes.getState().connect(repo);
  await until(() => useNotes.getState().hydrated);
});
afterAll(async () => {
  disconnect();
  await db.delete();
});

const photo = (id: string): { media: Photo; parts: AssetPart[] } => ({
  media: { id, kind: 'photo', mime: 'image/jpeg', parts: 1, width: 4, height: 3, caption: id, strokes: [] },
  parts: [{ id: id + '_0', assetId: id, index: 0, data: btoa(id) }],
});
const ids = (noteId: string) => useNotes.getState().notes[noteId]?.media?.map((m) => m.id);
const partsOf = (assetId: string) => db.mediaParts.where('assetId').equals(assetId).count();

describe('fotos de una nota', () => {
  it('añade, sustituye en su sitio y vuelve a poner en su posición', async () => {
    const s = useNotes.getState();
    const n = s.create({ title: 'Con fotos' });
    for (const id of ['a', 'b', 'c']) await s.attach(n.id, photo(id).media, photo(id).parts);
    expect(ids(n.id)).toEqual(['a', 'b', 'c']);

    // Replace keeps the slot; the old file goes away with it.
    await useNotes.getState().attach(n.id, photo('b2').media, photo('b2').parts, { replace: 'b' });
    expect(ids(n.id)).toEqual(['a', 'b2', 'c']);
    await until(async () => (await partsOf('b')) === 0);
    expect(await partsOf('b2')).toBe(1);

    // Remove, then undo puts it back where it was, file included.
    useNotes.getState().update(n.id, { media: useNotes.getState().notes[n.id]!.media!.filter((m) => m.id !== 'a') });
    await useNotes.getState().flush();
    await until(async () => (await partsOf('a')) === 0);
    await useNotes.getState().attach(n.id, photo('a').media, photo('a').parts, { at: 0 });
    expect(ids(n.id)).toEqual(['a', 'b2', 'c']);
    expect(await partsOf('a')).toBe(1);
    const blob = await repo.readAsset(photo('a').media);
    expect(await blob?.text()).toBe('a');
  });
});
