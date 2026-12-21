import { beforeEach, describe, expect, it } from 'vitest';
import { dayItems, dayNoteId } from '@/core/agenda';
import { createNote } from '@/core/note';
import { useNotes } from '@/features/notes/notesStore';
import { addActivity, addRoutine, cycleState, markDoneById, moveActivity, noteIntoPage, noteToActivity, removeActivity } from './agendaActions';
import { useUi } from '@/features/shell/uiStore';
import { indexAgenda } from './useAgenda';

const D1 = '2026-12-18';
const D2 = '2026-12-19';
const notes = () => useNotes.getState().notes;
const items = (day: string) => {
  const idx = indexAgenda(notes());
  const meta = idx.pages.get(day);
  return dayItems(meta?.activities, idx.routines, day, meta?.skipped);
};

beforeEach(() => {
  useNotes.setState({ notes: {}, labels: [] });
});

describe('agenda actions', () => {
  it('creates a day page only when something is written, with a stable id', () => {
    expect(Object.keys(notes())).toHaveLength(0);
    addActivity(D1, 'Dentista', '10:30');
    expect(notes()[dayNoteId(D1)]).toBeDefined();
    expect(notes()[dayNoteId(D1)]!.agenda?.day).toBe(D1);
    expect(items(D1)[0]).toMatchObject({ text: 'Dentista', time: '10:30', state: 'todo' });
  });

  it('changes the state of an activity', () => {
    addActivity(D1, 'Comprar pan');
    cycleState(D1, items(D1)[0]!);
    expect(items(D1)[0]!.state).toBe('doing');
  });

  it('moves an activity to another day', () => {
    addActivity(D1, 'Llamar');
    moveActivity(D1, items(D1)[0]!, D2);
    expect(items(D1)).toHaveLength(0);
    expect(items(D2).map((a) => a.text)).toEqual(['Llamar']);
  });

  it('removes an activity', () => {
    addActivity(D1, 'Borrar');
    removeActivity(D1, items(D1)[0]!);
    expect(items(D1)).toHaveLength(0);
  });

  it('shows a routine every due day and saves it on first change', () => {
    addRoutine({ text: 'Estirar', repeat: 'daily', from: D1 });
    expect(items(D2)[0]).toMatchObject({ text: 'Estirar', virtual: true });
    cycleState(D2, items(D2)[0]!);
    expect(items(D2)).toHaveLength(1);
    expect(items(D2)[0]).toMatchObject({ state: 'doing', routineId: expect.any(String) });
    expect(items(D2)[0]!.virtual).toBeUndefined();
  });

  it('«Hecho» on a routine notification ticks the copy already written on that day', () => {
    addRoutine({ text: 'Estirar', repeat: 'daily', from: D1 });
    const virtualId = items(D2)[0]!.id;
    cycleState(D2, items(D2)[0]!); // written on the day with its own id
    markDoneById(D2, virtualId);
    expect(items(D2)).toHaveLength(1);
    expect(items(D2)[0]!.state).toBe('done');
  });

  it('moving or removing a routine occurrence leaves the other days alone', () => {
    addRoutine({ text: 'Estirar', repeat: 'daily', from: D1 });
    moveActivity(D1, items(D1)[0]!, '2026-12-25');
    expect(items(D1)).toHaveLength(0);
    expect(items(D2)).toHaveLength(1);
    expect(items('2026-12-25')).toHaveLength(1);
  });

  it('keeps routine definitions out of every notes section', async () => {
    const { selectSection } = await import('@/features/notes/selectors');
    addRoutine({ text: 'Estirar', repeat: 'daily', from: D1 });
    addActivity(D1, 'x');
    const shown = selectSection(notes(), { kind: 'notes' }, '').others;
    expect(shown.map((n) => n.agenda?.routine)).not.toContain(expect.anything());
    expect(shown).toHaveLength(1);
  });

  it('turns a note into an activity and into text on the day page', () => {
    const n = createNote('n1', 1, { title: 'Idea', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'cuerpo' }] }] }, text: 'cuerpo' });
    useNotes.setState({ notes: { n1: n } });
    noteToActivity('n1', D1, '09:00');
    expect(items(D1)[0]).toMatchObject({ text: 'Idea', noteId: 'n1', time: '09:00' });
    noteIntoPage('n1', D2);
    expect(notes()[dayNoteId(D2)]!.text).toContain('cuerpo');
  });
});

describe('agenda safety', () => {
  it('undoing a removal keeps what was added meanwhile', () => {
    addActivity(D1, 'uno');
    removeActivity(D1, items(D1)[0]!);
    addActivity(D1, 'dos');
    useUi.getState().toasts.at(-1)!.action!.run();
    expect(items(D1).map((a) => a.text).sort()).toEqual(['dos', 'uno']);
  });

  it('an old conflict copy never stands in for the page of its day', () => {
    addActivity(D1, 'real');
    const copy = createNote('zz-copy', 1, { agenda: { day: D1, activities: [{ id: 'old', text: 'vieja', state: 'todo' }] } });
    useNotes.setState({ notes: { ...notes(), [copy.id]: copy } });
    expect(items(D1).map((a) => a.text)).toEqual(['real']);
  });
});

describe('agenda index', () => {
  it('updates from the changed notes only and keeps its identity when nothing shown changed', async () => {
    const { updateIndex } = await import('./useAgenda');
    addActivity(D1, 'uno');
    const idx = indexAgenda(notes());
    const id = dayNoteId(D1);
    useNotes.getState().update(id, { text: 'escrito' });
    // Text on a day that already had a dot: same index object.
    expect(updateIndex(idx, notes(), [id])).toBe(idx);
    addActivity(D2, 'dos');
    const next = updateIndex(idx, notes(), [dayNoteId(D2)]);
    expect(next).not.toBe(idx);
    expect(next.filled.has(D2)).toBe(true);
    expect(next.pages.get(D1)).toBe(idx.pages.get(D1));
    useNotes.getState().trash(dayNoteId(D2));
    expect(updateIndex(next, notes(), [dayNoteId(D2)]).filled.has(D2)).toBe(false);
  });
});
