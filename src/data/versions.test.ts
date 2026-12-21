import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNote, type Note } from '@/core/note';
import { NotesDatabase } from './db';
import { DexieNotesRepository, VERSION_EVERY_MS, VERSIONS_PER_NOTE } from './repository';

const databases: NotesDatabase[] = [];
function setup() {
  const db = new NotesDatabase('test-versions-' + crypto.randomUUID());
  databases.push(db);
  return { db, repo: new DexieNotesRepository(db) };
}
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(databases.splice(0).map((db) => db.delete()));
});

let clock = 1_800_000_000_000;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
});
function later(ms: number): void {
  clock += ms;
  vi.setSystemTime(clock);
}
const words = (note: Note, text: string): Note => ({
  ...note,
  text,
  doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
  updatedAt: Date.now(),
  editedAt: Date.now(),
});

describe('historial de versiones', () => {
  it('guarda lo que decía la nota antes de cada sesión de edición, no en cada tecla', async () => {
    const { repo } = setup();
    let note = words(createNote('a', Date.now()), 'uno');
    await repo.putNotes([note]);
    expect(await repo.listVersions('a')).toEqual([]);

    note = words(note, 'uno dos');
    await repo.putNotes([note]);
    note = words(note, 'uno dos tres');
    await repo.putNotes([note]);
    expect((await repo.listVersions('a')).map((v) => v.text)).toEqual(['uno']);

    later(VERSION_EVERY_MS + 1);
    note = words(note, 'otra cosa');
    await repo.putNotes([note]);
    expect((await repo.listVersions('a')).map((v) => v.text)).toEqual(['uno dos tres', 'uno']);
  });

  it('no guarda versiones por cambios que no tocan el texto', async () => {
    const { repo } = setup();
    const note = words(createNote('a', Date.now()), 'hola');
    await repo.putNotes([note]);
    await repo.putNotes([{ ...note, pinned: true, color: 'rose', updatedAt: Date.now() + 1 }]);
    expect(await repo.listVersions('a')).toEqual([]);
  });

  it('guarda la versión local cuando llega otra desde otro dispositivo', async () => {
    const { repo } = setup();
    const note = words(createNote('a', Date.now()), 'en el móvil');
    await repo.putNotes([note]);
    await repo.ackChanges(await repo.pendingChanges(10));
    later(1000);
    await repo.applyRemote([{ key: 'n:a', rev: Date.now() + 5, data: words(note, 'en el portátil') }]);
    expect((await repo.listVersions('a')).map((v) => v.text)).toEqual(['en el móvil']);
  });

  it('saveVersion guarda al momento para poder deshacer una restauración', async () => {
    const { repo } = setup();
    let note = words(createNote('a', Date.now()), 'uno');
    await repo.putNotes([note]);
    note = words(note, 'dos');
    await repo.putNotes([note]);
    await repo.saveVersion(note);
    expect((await repo.listVersions('a')).map((v) => v.text)).toEqual(['dos', 'uno']);
    // The same words twice in a row are not repeated.
    await repo.saveVersion(note);
    expect(await repo.listVersions('a')).toHaveLength(2);
  });

  it(`conserva como mucho ${VERSIONS_PER_NOTE} versiones y las borra con la nota`, async () => {
    const { repo } = setup();
    let note = words(createNote('a', Date.now()), 'v0');
    await repo.putNotes([note]);
    for (let i = 1; i <= VERSIONS_PER_NOTE + 5; i++) {
      later(VERSION_EVERY_MS + 1);
      note = words(note, `v${i}`);
      await repo.putNotes([note]);
    }
    const list = await repo.listVersions('a');
    expect(list).toHaveLength(VERSIONS_PER_NOTE);
    expect(list[0]!.text).toBe(`v${VERSIONS_PER_NOTE + 4}`);
    await repo.deleteNotes(['a']);
    expect(await repo.listVersions('a')).toEqual([]);
  });

  it('no guarda historial de los productos de la compra', async () => {
    const { repo } = setup();
    const item = { ...words(createNote('p', Date.now()), 'leche'), shop: { pending: true } } as Note;
    await repo.putNotes([item]);
    await repo.putNotes([words(item, 'leche x2')]);
    expect(await repo.listVersions('p')).toEqual([]);
  });

  it('lo que quedó a medias en una pestaña cerrada no se pierde si ya hay algo más nuevo guardado', async () => {
    const { repo } = setup();
    const journal = words(createNote('a', Date.now()), 'escrito justo antes de cerrar');
    later(1000);
    await repo.putNotes([words(journal, 'llegó de otro dispositivo')]);
    await repo.recover([journal]);
    expect((await repo.exportAll()).notes[0]?.text).toBe('llegó de otro dispositivo');
    expect((await repo.listVersions('a')).map((v) => v.text)).toEqual(['escrito justo antes de cerrar']);
  });

  it('importar una copia con registros incompletos no estropea nada y guarda lo que había', async () => {
    const { repo } = setup();
    const mine = words(createNote('a', 1), 'mío');
    await repo.putNotes([mine]);
    later(1000);
    const partial = { id: 'b', doc: mine.doc, updatedAt: 5, title: 'sin etiquetas' } as Note;
    const notes = [words(mine, 'de la copia'), partial, null as unknown as Note, { id: 'c' } as Note];
    expect(await repo.importAll({ app: 'cookyecatnotes', version: 2, exportedAt: 1, notes, labels: [] })).toBe(2);
    const all = (await repo.exportAll()).notes;
    expect(all.find((n) => n.id === 'b')?.labels).toEqual([]);
    expect((await repo.listVersions('a')).map((v) => v.text)).toEqual(['mío']);
  });
});
