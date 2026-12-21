import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNote, type RichDoc } from '@/core/note';
import { NotesDatabase } from '@/data/db';
import { DexieNotesRepository } from '@/data/repository';
import { dayNoteId } from '@/core/agenda';
import { activityToNote, addActivity, ensureDay, saveEvent } from '@/features/agenda/agendaActions';
import { useNotes } from './notesStore';

const doc = (text: string): RichDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean | Promise<boolean>, ms = 3000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('timeout');
    await wait(20);
  }
}

const db = new NotesDatabase('store-' + crypto.randomUUID());
const repo = new DexieNotesRepository(db);
let disconnect: () => void;

beforeAll(async () => {
  // A previous session was killed before IndexedDB committed this edit.
  localStorage.setItem('ccn.journal', JSON.stringify([createNote('lost', 1, { title: 'Sobrevivo', text: 'x' })]));
  // …and two tabs were editing at once: each kept its own journal.
  localStorage.setItem('ccn.journal.tabA', JSON.stringify([{ ...createNote('both', 1, { title: 'Vieja' }), updatedAt: 5 }]));
  localStorage.setItem(
    'ccn.journal.tabB',
    JSON.stringify([
      { ...createNote('both', 1, { title: 'Nueva' }), updatedAt: 9 },
      createNote('tabB', 1, { title: 'De la otra pestaña' }),
    ]),
  );
  disconnect = useNotes.getState().connect(repo);
  await until(() => useNotes.getState().hydrated);
});
afterAll(async () => {
  disconnect();
  await db.delete();
});

const stored = async (id: string) => db.notes.get(id);
/** Every journal in localStorage (one per tab since 1.28, plus the old shared key). */
const journals = (): string | null => {
  const keys = Object.keys(localStorage).filter((k) => k === 'ccn.journal' || k.startsWith('ccn.journal.'));
  return keys.length ? keys.map((k) => localStorage.getItem(k)).join('') : null;
};

describe('store de notas: nada se pierde', () => {
  it('recupera al arrancar las ediciones que no llegaron a guardarse', async () => {
    await until(async () => (await stored('lost'))?.title === 'Sobrevivo');
    await until(async () => (await stored('tabB'))?.title === 'De la otra pestaña');
    // The newest version of a note journaled by two tabs wins.
    expect((await stored('both'))?.title).toBe('Nueva');
    await until(() => journals() === null);
  });

  it('cada edición se refleja al instante en el diario de emergencia', async () => {
    const s = useNotes.getState();
    const n = s.create();
    s.update(n.id, { title: 'Escribiendo' });
    // Synchronous: before any IndexedDB write could have happened.
    expect(journals()).toContain('Escribiendo');
    // This tab writes its own key, never the shared one another tab could overwrite.
    expect(localStorage.getItem('ccn.journal')).toBeNull();
    await until(async () => (await stored(n.id))?.title === 'Escribiendo');
    await until(() => journals() === null);
  });

  it('al ocultar la app se guarda enseguida lo pendiente', async () => {
    const s = useNotes.getState();
    const n = s.create();
    s.setDoc(n.id, doc('hola'));
    window.dispatchEvent(new Event('pagehide'));
    await until(async () => (await stored(n.id))?.text === 'hola', 300);
  });

  it('archivar o deshacer no cambia la fecha de edición (la nota no salta de sitio)', async () => {
    const s = useNotes.getState();
    const n = s.create();
    s.update(n.id, { title: 'Fija' });
    const edited = useNotes.getState().notes[n.id]!.editedAt;
    await wait(5);
    s.setArchived(n.id, true);
    s.setArchived(n.id, false);
    s.trash(n.id);
    s.restore(n.id);
    const after = useNotes.getState().notes[n.id]!;
    expect(after.editedAt).toBe(edited);
    expect(after.updatedAt).toBeGreaterThan(edited!);
  });

  it('eliminar para siempre se puede deshacer y no toca la base de datos hasta el final', async () => {
    const s = useNotes.getState();
    const n = s.create();
    s.update(n.id, { title: 'Casi borrada' });
    await s.flush();
    const undo = s.deleteForever([n.id]);
    expect(useNotes.getState().notes[n.id]).toBeUndefined();
    await wait(50);
    expect(await stored(n.id)).toBeDefined();
    undo();
    expect(useNotes.getState().notes[n.id]?.title).toBe('Casi borrada');
    // Confirmed deletions are written when the app goes to the background.
    useNotes.getState().deleteForever([n.id]);
    window.dispatchEvent(new Event('pagehide'));
    await until(async () => (await stored(n.id)) === undefined);
  });

  it('un cambio de otro dispositivo mientras escribo se fusiona, no se pisa', async () => {
    const s = useNotes.getState();
    const n = s.create();
    s.update(n.id, { title: 'Original' });
    s.setDoc(n.id, doc('cuerpo'));
    await s.flush();
    await until(async () => (await stored(n.id))?.text === 'cuerpo');
    await repo.ackChanges(await repo.pendingChanges(100)); // already synced
    await wait(50);
    // Typing here (not written yet)…
    s.setDoc(n.id, doc('cuerpo y más'));
    // …while sync stores a rename from another device.
    const remote = { ...(await stored(n.id))!, title: 'Renombrada', updatedAt: Date.now() + 10 };
    await repo.applyRemote([{ key: `n:${n.id}`, rev: Date.now() + 60_000, data: remote }]);
    await until(() => useNotes.getState().notes[n.id]?.title === 'Renombrada');
    await s.flush();
    await until(async () => {
      const x = await stored(n.id);
      return x?.title === 'Renombrada' && x.text === 'cuerpo y más';
    });
    expect(Object.values(useNotes.getState().notes).filter((x) => x.title.includes('otra versión'))).toHaveLength(0);
  });

  it('una nota nueva que se deja vacía no deja rastro', async () => {
    const s = useNotes.getState();
    const n = s.create();
    s.deleteForever([n.id]);
    window.dispatchEvent(new Event('pagehide'));
    await wait(50);
    expect(await stored(n.id)).toBeUndefined();
    expect(await db.outbox.get(`n:${n.id}`)).toBeUndefined();
  });

  it('un evento nuevo de la agenda se guarda en la base de datos (no se queda solo en memoria)', async () => {
    const event = { name: 'Vacaciones', start: '2026-08-01', end: '2026-08-15', color: '#517858' };
    const id = saveEvent(event);
    expect(id).not.toBeNull();
    await until(async () => (await stored(id!))?.agenda?.event?.name === 'Vacaciones');
    expect(await db.outbox.get(`n:${id}`)).toBeDefined();
    // Editing it keeps the same record.
    expect(saveEvent({ ...event, end: '2026-08-20' }, id!)).toBe(id);
    await until(async () => (await stored(id!))?.agenda?.event?.end === '2026-08-20');
    // An event deleted meanwhile is not brought back by an old form.
    useNotes.getState().deleteForever([id!]);
    expect(saveEvent(event, id!)).toBeNull();
  });

  it('el sello de lacre de un día se guarda aunque el día no tuviera nada', async () => {
    const day = '2026-09-09';
    useNotes.getState().update(ensureDay(day).id, { seal: 'special' });
    await until(async () => (await stored(dayNoteId(day)))?.seal === 'special');
  });

  it('la nota creada desde una actividad se guarda aunque no se escriba nada más en ella', async () => {
    const day = '2026-09-10';
    const item = addActivity(day, 'Preparar viaje');
    activityToNote(day, item, null);
    const noteId = useNotes.getState().notes[dayNoteId(day)]!.agenda!.activities![0]!.noteId!;
    await until(async () => (await stored(noteId))?.title === 'Preparar viaje');
  });
});
