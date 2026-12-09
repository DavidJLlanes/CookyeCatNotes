import { afterEach, describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import type { AssetPart, Photo } from '@/core/media';
import { NotesDatabase } from './db';
import { DexieNotesRepository } from './repository';

const databases: NotesDatabase[] = [];
function setup() {
  const db = new NotesDatabase('test-media-' + crypto.randomUUID());
  databases.push(db);
  return { db, repo: new DexieNotesRepository(db) };
}
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});
const photo: Photo = {
  id: 'picture',
  mime: 'image/webp',
  parts: 2,
  kind: 'photo',
  width: 800,
  height: 500,
  caption: 'Babia',
  strokes: [],
};
const parts: AssetPart[] = [
  { id: 'picture_0', assetId: 'picture', index: 0, data: btoa('ABC') },
  { id: 'picture_1', assetId: 'picture', index: 1, data: btoa('DEF') },
];

describe('archivos, sincronización y copias de seguridad', () => {
  it('guarda nota y archivo en la misma transacción y recupera ambos desde la copia', async () => {
    const { repo } = setup(),
      restored = setup().repo;
    const note = createNote('photo-note', 1, { media: [photo] });
    await repo.putNotes([note], parts);
    expect((await repo.readAsset(photo))?.size).toBe(6);
    const queued = await repo.pendingChanges(10);
    expect(queued.map((x) => x.key).sort()).toEqual(['m:picture_0', 'm:picture_1', 'n:photo-note']);
    await restored.importAll(await repo.exportAll());
    expect((await restored.readAsset(photo))?.size).toBe(6);
    expect((await restored.exportAll()).notes[0]?.media).toEqual([photo]);
  });

  it('acepta copias antiguas y archivos recibidos fuera de orden', async () => {
    const { repo } = setup();
    await repo.importAll({
      app: 'cookyecatnotes',
      version: 1,
      exportedAt: 1,
      notes: [createNote('old', 1)],
      labels: [],
    });
    expect((await repo.exportAll()).notes).toHaveLength(1);
    await repo.applyRemote([{ key: 'm:picture_1', rev: 10, data: parts[1]! }]);
    expect(await repo.readAsset(photo)).toBeNull();
    await repo.applyRemote([{ key: 'm:picture_0', rev: 11, data: parts[0]! }]);
    expect((await repo.readAsset(photo))?.size).toBe(6);
    await repo.applyRemote([{ key: 'm:picture_0', rev: 5, data: null }]);
    expect((await repo.readAsset(photo))?.size).toBe(6);
  });

  it('conserva una imagen compartida al borrar una copia', async () => {
    const { repo } = setup();
    await repo.putNotes([createNote('a', 1, { media: [photo] }), createNote('b', 2, { media: [photo] })], parts);
    await repo.deleteNotes(['a']);
    expect((await repo.readAsset(photo))?.size).toBe(6);
    await repo.deleteNotes(['b']);
    expect(await repo.readAsset(photo)).toBeNull();
  });
});
