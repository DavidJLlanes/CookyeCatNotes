import { afterEach, describe, expect, it } from 'vitest';
import { createNote, type Note } from '@/core/note';
import { NotesDatabase } from './db';
import { DexieNotesRepository, type Snapshot } from './repository';

const databases: NotesDatabase[] = [];
function setup() {
  const db = new NotesDatabase('test-feed-' + crypto.randomUUID());
  databases.push(db);
  return new DexieNotesRepository(db);
}
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});

/** Resolves with the next snapshot that satisfies `ready` (the feed may emit more than once per write). */
function watch(repo: DexieNotesRepository) {
  const seen: Snapshot[] = [];
  const waiting: { ready: (s: Snapshot) => boolean; resolve: (s: Snapshot) => void }[] = [];
  const off = repo.subscribe((s) => {
    seen.push(s);
    waiting.filter((w) => w.ready(s)).forEach((w) => (waiting.splice(waiting.indexOf(w), 1), w.resolve(s)));
  });
  return {
    off,
    until: (ready: (s: Snapshot) => boolean) =>
      new Promise<Snapshot>((resolve) => {
        const hit = seen.find(ready);
        if (hit) resolve(hit);
        else waiting.push({ ready, resolve });
      }),
  };
}
const byId = (s: Snapshot, id: string): Note | undefined => s.notes.find((n) => n.id === id);

describe('flujo incremental de notas', () => {
  it('una nota que no cambia conserva el mismo objeto entre emisiones', async () => {
    const repo = setup();
    await repo.putNotes([createNote('a', 1), createNote('b', 2)]);
    const feed = watch(repo);
    const first = await feed.until((s) => s.notes.length === 2);
    await repo.putNotes([{ ...byId(first, 'a')!, title: 'cambiada', updatedAt: 10 }]);
    const second = await feed.until((s) => byId(s, 'a')?.title === 'cambiada');
    expect(byId(second, 'b')).toBe(byId(first, 'b'));
    expect(byId(second, 'a')).not.toBe(byId(first, 'a'));
    feed.off();
  });

  it('refleja altas y bajas', async () => {
    const repo = setup();
    const feed = watch(repo);
    await repo.putNotes([createNote('a', 1), createNote('b', 2)]);
    await feed.until((s) => s.notes.length === 2);
    await repo.deleteNotes(['a']);
    const after = await feed.until((s) => s.notes.length === 1);
    expect(after.notes.map((n) => n.id)).toEqual(['b']);
    feed.off();
  });

  it('borrar una etiqueta actualiza las notas que la usaban', async () => {
    const repo = setup();
    await repo.putLabel({ id: 'l', name: 'Casa', createdAt: 1 });
    await repo.putNotes([createNote('a', 1, { labels: ['l'] })]);
    const feed = watch(repo);
    await feed.until((s) => byId(s, 'a')?.labels.length === 1);
    await repo.deleteLabel('l');
    const after = await feed.until((s) => byId(s, 'a')?.labels.length === 0);
    expect(byId(after, 'a')!.updatedAt).toBeGreaterThan(1);
    feed.off();
  });

  it('carga masiva: una lectura completa devuelve todas las notas', async () => {
    const repo = setup();
    await repo.putNotes(Array.from({ length: 450 }, (_, i) => createNote('n' + i, i + 1)));
    const feed = watch(repo);
    const all = await feed.until((s) => s.notes.length === 450);
    expect(new Set(all.notes.map((n) => n.id)).size).toBe(450);
    feed.off();
  });
});
