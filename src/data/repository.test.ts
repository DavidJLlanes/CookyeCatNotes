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

describe('sincronización sin pérdida de ediciones', () => {
  const textDoc = (text: string) => ({
    type: 'doc' as const,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  async function synced(repo: DexieNotesRepository, note: ReturnType<typeof createNote>) {
    await repo.putNotes([note]);
    await repo.ackChanges(await repo.pendingChanges(10));
  }

  it('una edición remota no borra una edición local pendiente de subir', async () => {
    const { repo } = setup();
    const base = createNote('n', 1, { title: 'Lista', doc: textDoc('a'), text: 'a' });
    await synced(repo, base);
    const baseRev = (await repo.pendingChanges(10)).length;
    expect(baseRev).toBe(0);
    // Local edit (offline) on the body…
    await repo.putNotes([{ ...base, doc: textDoc('a + local'), text: 'a + local', updatedAt: 2 }]);
    // …while another device renamed it.
    await repo.applyRemote([
      { key: 'n:n', rev: Date.now() + 60_000, data: { ...base, title: 'Lista nueva', updatedAt: 3 } },
    ]);
    const [stored] = (await repo.exportAll()).notes;
    expect(stored?.title).toBe('Lista nueva');
    expect(stored?.text).toBe('a + local');
    // The merged version is queued to upload, with a revision above the remote one.
    const queued = await repo.pendingChanges(10);
    expect(queued.map((c) => c.key)).toEqual(['n:n']);
  });

  it('el mismo texto editado en dos dispositivos deja las dos versiones', async () => {
    const { repo } = setup();
    const base = createNote('n', 1, { doc: textDoc('a'), text: 'a' });
    await synced(repo, base);
    await repo.putNotes([{ ...base, doc: textDoc('a + A'), text: 'a + A', updatedAt: 2 }]);
    await repo.applyRemote([
      { key: 'n:n', rev: Date.now() + 60_000, data: { ...base, doc: textDoc('a + B'), text: 'a + B', updatedAt: 3 } },
    ]);
    const texts = (await repo.exportAll()).notes.map((n) => n.text).sort();
    expect(texts).toEqual(['a + A', 'a + B']);
  });

  it('borrada en otro dispositivo pero editada aquí: la nota se conserva', async () => {
    const { repo } = setup();
    const base = createNote('n', 1, { doc: textDoc('a'), text: 'a' });
    await synced(repo, base);
    await repo.putNotes([{ ...base, text: 'importante', updatedAt: 2 }]);
    await repo.applyRemote([{ key: 'n:n', rev: Date.now() + 60_000, data: null }]);
    expect((await repo.exportAll()).notes.map((n) => n.text)).toEqual(['importante']);
    expect((await repo.pendingChanges(10))[0]?.rev).toBeGreaterThan(Date.now());
  });

  it('el eco de nuestra propia subida no cambia nada', async () => {
    const { repo } = setup();
    const note = createNote('n', 1, { text: 'x' });
    await repo.putNotes([note]);
    const sent = await repo.pendingChanges(10);
    await repo.ackChanges(sent);
    await repo.putNotes([{ ...note, text: 'y', updatedAt: 2 }]);
    await repo.applyRemote(sent);
    expect((await repo.exportAll()).notes[0]?.text).toBe('y');
  });

  it('unirse a la sincronización no hace que copias viejas parezcan más nuevas', async () => {
    const { repo } = setup();
    const note = createNote('n', 1, { text: 'vieja' });
    await repo.applyRemote([{ key: 'n:n', rev: 500, data: note }]);
    await repo.markAllChanged();
    expect((await repo.pendingChanges(10))[0]?.rev).toBe(500);
  });

  it('putNotes fusiona si el almacenamiento cambió desde la versión que se editó', async () => {
    const { repo } = setup();
    const base = createNote('n', 1, { title: 'T', doc: textDoc('a'), text: 'a' });
    await synced(repo, base);
    await repo.applyRemote([
      { key: 'n:n', rev: Date.now() + 60_000, data: { ...base, title: 'T remoto', updatedAt: 5 } },
    ]);
    await repo.putNotes(
      [{ ...base, doc: textDoc('a local'), text: 'a local', updatedAt: 6 }],
      [],
      new Map([['n', base]]),
    );
    const all = (await repo.exportAll()).notes;
    expect(all).toHaveLength(1);
    const stored = all[0];
    expect(stored?.title).toBe('T remoto');
    expect(stored?.text).toBe('a local');
  });

  it('recover no pisa una versión más nueva y sí repone la perdida', async () => {
    const { repo } = setup();
    const newer = createNote('a', 1, { text: 'nueva', updatedAt: 10 });
    await repo.putNotes([newer]);
    await repo.recover([{ ...newer, text: 'vieja', updatedAt: 5 }, createNote('b', 1, { text: 'perdida' })]);
    const notes = (await repo.exportAll()).notes;
    expect(notes.find((n) => n.id === 'a')?.text).toBe('nueva');
    expect(notes.find((n) => n.id === 'b')?.text).toBe('perdida');
  });

  it('recover no deja una foto a medias: conserva la anterior y el texto nuevo', async () => {
    const { repo, db } = setup();
    const before = createNote('p', 1, { text: 'antes', updatedAt: 2, media: [photo] });
    await repo.putNotes([before], parts);
    // The app was killed while swapping the photo: the new one's pieces never arrived.
    const half: Photo = { ...photo, id: 'half', parts: 3 };
    await db.mediaParts.put({ id: 'half_0', assetId: 'half', index: 0, data: btoa('X') });
    await repo.recover([{ ...before, text: 'después', updatedAt: 9, media: [half] }]);
    const after = await db.notes.get('p');
    expect(after?.text).toBe('después');
    expect(after?.media?.map((m) => m.id)).toEqual(['picture']);
    expect(await repo.readAsset(after!.media![0]!)).not.toBeNull();
  });
});

describe('copias de seguridad', () => {
  it('importar una copia antigua no deshace ediciones posteriores y repone lo que falta', async () => {
    const { repo } = setup();
    const old = createNote('a', 1, { text: 'antes', updatedAt: 1 });
    const backup = {
      app: 'cookyecatnotes' as const,
      version: 2 as const,
      exportedAt: 1,
      labels: [],
      notes: [old, createNote('b', 1, { text: 'borrada' })],
    };
    await repo.putNotes([{ ...old, text: 'después', updatedAt: 9 }]);
    await repo.importAll(backup);
    const notes = (await repo.exportAll()).notes;
    expect(notes.find((n) => n.id === 'a')?.text).toBe('después');
    expect(notes.find((n) => n.id === 'b')?.text).toBe('borrada');
  });

  it('restaurar una copia con una etiqueta recreada no falla y devuelve cuántas notas repuso', async () => {
    const { repo } = setup();
    expect(await repo.isEmpty()).toBe(true);
    await repo.putLabel({ id: 'nueva', name: 'Casa', createdAt: 1 });
    expect(await repo.isEmpty()).toBe(false);
    const n = await repo.importAll({
      app: 'cookyecatnotes',
      version: 2,
      exportedAt: 1,
      labels: [{ id: 'vieja', name: 'Casa', createdAt: 1 }],
      notes: [createNote('x', 1, { labels: ['vieja'] })],
    });
    expect(n).toBe(1);
    const all = await repo.exportAll();
    expect(all.labels).toHaveLength(1);
    expect(all.notes[0]?.labels).toEqual(['nueva']);
    expect(await repo.countNotes()).toBe(1);
    expect(await repo.pendingCount()).toBeGreaterThan(0);
  });
});

describe('borrados que llegan de otro dispositivo', () => {
  it('guarda la nota 30 días y la puede recuperar', async () => {
    const { repo } = setup();
    const note = createNote('keep', 1, { title: 'Importante' } as never);
    await repo.putNotes([note]);
    await repo.ackChanges(await repo.pendingChanges(10));
    await repo.applyRemote([{ key: 'n:keep', rev: Date.now() + 10, data: null }]);
    expect(await repo.countNotes()).toBe(0);
    expect(await repo.countGraveyard()).toBe(1);
    expect(await repo.restoreGraveyard()).toBe(1);
    expect(await repo.countNotes()).toBe(1);
    expect(await repo.countGraveyard()).toBe(0);
    expect((await repo.pendingChanges(10)).map((c) => c.key)).toEqual(['n:keep']);
  });

  it('un borrado no verificable se supera con una revisión válida, aunque sea absurda', async () => {
    const { repo } = setup();
    await repo.putNotes([createNote('victim', 1)]);
    await repo.ackChanges(await repo.pendingChanges(10));
    await repo.outbid([{ key: 'n:victim', rev: Number.MAX_SAFE_INTEGER }]);
    const [queued] = await repo.pendingChanges(10);
    expect(queued?.key).toBe('n:victim');
    expect(Number.isSafeInteger(queued!.rev)).toBe(true);
    expect(queued!.rev).toBeLessThan(Date.now() + 1000);
    // Nada que proteger si la nota no está aquí.
    await repo.outbid([{ key: 'n:nothing', rev: 5 }]);
    expect((await repo.pendingChanges(10)).length).toBe(1);
  });

  it('una etiqueta remota con el mismo nombre que una local no bloquea la sincronización', async () => {
    const { db, repo } = setup();
    await repo.putLabel({ id: 'local1', name: 'Compra', createdAt: 1 });
    await repo.putNotes([createNote('tagged', 1, { labels: ['local1'] })]);
    await repo.ackChanges(await repo.pendingChanges(10));
    const remote = createNote('remote-note', 2);
    await repo.applyRemote([
      { key: 'l:remote1', rev: Date.now(), data: { id: 'remote1', name: 'Compra', createdAt: 2 } },
      { key: 'n:remote-note', rev: Date.now(), data: remote },
    ]);
    expect(await db.notes.get('remote-note')).toBeTruthy();
    expect((await db.labels.toArray()).map((l) => l.id)).toEqual(['remote1']);
    expect((await db.notes.get('tagged'))?.labels).toEqual(['remote1']);
    const queued = (await repo.pendingChanges(10)).map((c) => c.key).sort();
    expect(queued).toEqual(['l:local1', 'n:tagged']);
  });
});
