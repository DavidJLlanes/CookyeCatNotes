import { afterEach, describe, expect, it } from 'vitest';
import { createNote, type Note } from '@/core/note';
import { mergeNote } from '@/core/noteMerge';
import { NotesDatabase } from './db';
import { DexieNotesRepository, type Snapshot } from './repository';

const databases: NotesDatabase[] = [];
function setup() {
  const db = new NotesDatabase('robust-' + crypto.randomUUID());
  databases.push(db);
  return { db, repo: new DexieNotesRepository(db) };
}
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hola' }] }] };
const broken = (id: string): Note => ({ id, doc: { type: 'doc', content: 'x' }, updatedAt: 5, media: {}, labels: 'casa', reminder: { at: 'mañana' } }) as never;

function firstSnapshot(repo: DexieNotesRepository): Promise<Snapshot> {
  return new Promise((resolve) => {
    const stop = repo.subscribe((s) => {
      stop();
      resolve(s);
    });
  });
}

describe('notas mal formadas', () => {
  it('una copia con campos rotos se importa ya reparada', async () => {
    const { db, repo } = setup();
    expect(await repo.importAll({ app: 'cookyecatnotes', version: 2, exportedAt: 1, notes: [broken('a')], labels: [] })).toBe(1);
    const stored = (await db.notes.get('a'))!;
    expect(stored.doc.content).toEqual([]);
    expect(stored.labels).toEqual([]);
    expect(stored.media).toBeUndefined();
    expect(stored.reminder).toBeNull();
  });

  it('lo que llega por sincronización se repara antes de guardarlo', async () => {
    const { db, repo } = setup();
    await repo.applyRemote([{ key: 'n:b', rev: Date.now(), data: broken('b') }]);
    expect((await db.notes.get('b'))!.labels).toEqual([]);
  });

  it('una nota que ya estaba guardada rota se muestra reparada', async () => {
    const { db, repo } = setup();
    await db.notes.put({ ...broken('c'), title: 'x', text: 'x', order: 1, createdAt: 1 } as never);
    await repo.putNotes([createNote('d', 1, { doc: doc as never })]);
    const snap = await firstSnapshot(repo);
    const c = snap.notes.find((n) => n.id === 'c')!;
    expect(Array.isArray(c.labels)).toBe(true);
    expect(c.media).toBeUndefined();
    // A sound note keeps its very object.
    const d = snap.notes.find((n) => n.id === 'd')!;
    expect(d).toEqual(await db.notes.get('d'));
  });

  it('etiquetas y partes rotas de una copia se ignoran', async () => {
    const { repo } = setup();
    await repo.importAll({
      app: 'cookyecatnotes',
      version: 2,
      exportedAt: 1,
      notes: [],
      labels: [null, { id: 'x' }, { id: 'y', name: 'Bien', createdAt: 1 }] as never,
      mediaParts: [{ id: 'p' }] as never,
    });
    const snap = await firstSnapshot(repo);
    expect(snap.labels.map((l) => l.name)).toEqual(['Bien']);
  });
});

describe('etiquetas que solo difieren en mayúsculas', () => {
  it('al sincronizar se quedan en una', async () => {
    const { db, repo } = setup();
    await repo.putLabel({ id: 'a', name: 'Casa', createdAt: 1 });
    await repo.putNotes([createNote('n', 1, { labels: ['a'] })]);
    await repo.applyRemote([{ key: 'l:b', rev: Date.now() + 10, data: { id: 'b', name: 'casa', createdAt: 2 } }]);
    expect((await db.labels.toArray()).map((l) => l.id)).toEqual(['b']);
    expect((await db.notes.get('n'))!.labels).toEqual(['b']);
  });

  it('al importar una copia se reconocen como la misma', async () => {
    const { db, repo } = setup();
    await repo.putLabel({ id: 'a', name: 'Casa', createdAt: 1 });
    await repo.importAll({
      app: 'cookyecatnotes',
      version: 2,
      exportedAt: 1,
      notes: [createNote('n', 1, { labels: ['b'], updatedAt: 9 })],
      labels: [{ id: 'b', name: 'CASA', createdAt: 2 }],
    });
    expect((await db.labels.toArray()).map((l) => l.id)).toEqual(['a']);
    expect((await db.notes.get('n'))!.labels).toEqual(['a']);
  });
});

describe('fusión de notas', () => {
  it('no cambia las notas que recibe', () => {
    const base = createNote('d', 1, { agenda: { day: '2026-12-23', skipped: [] } });
    const local = { ...base, agenda: { day: '2026-12-23', skipped: ['r1'] }, updatedAt: 5 };
    const remote = { ...base, agenda: { day: '2026-12-23', skipped: ['r2'] }, updatedAt: 6 };
    const before = JSON.stringify([local, remote]);
    const { merged } = mergeNote(base, local, remote, { conflictId: 'c', now: 10 });
    expect(merged.agenda?.skipped).toEqual(['r1', 'r2']);
    expect(JSON.stringify([local, remote])).toBe(before);
  });
});
