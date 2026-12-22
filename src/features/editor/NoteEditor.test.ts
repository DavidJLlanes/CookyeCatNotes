import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useNotes } from '@/features/notes/notesStore';
import { useSettings } from '@/features/settings/settingsStore';
import { useUi } from '@/features/shell/uiStore';
import { NoteEditorHost } from './NoteEditor';

afterEach(() => {
  useUi.getState().closeEditor();
  vi.unstubAllGlobals();
});

it('renders both icon rows together on mobile without a format toggle and saves + returns home on a single tap of OK', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  if (!globalThis.CSS?.escape) {
    vi.stubGlobal('CSS', { escape: (s: string) => s });
  }
  vi.stubGlobal('innerHeight', 874);
  const viewport = Object.assign(new EventTarget(), { height: 874, width: 402, offsetTop: 0 });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 720px') || query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

  useSettings.setState({ reducedMotion: true, sounds: false, haptics: false });
  const note = useNotes.getState().create({ title: 'Nota móvil' });
  useUi.getState().setSection({ kind: 'archive' });
  useUi.getState().setQuery('filtro');
  useUi.getState().openEditor(note.id, null, true);

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(NoteEditorHost));
  });

  // Simulate iOS keyboard opening with interactive-widget=resizes-content
  await act(async () => {
    vi.stubGlobal('innerHeight', 495);
    viewport.height = 495;
    viewport.dispatchEvent(new Event('resize'));
  });

  const editorRoot = document.body.querySelector('[data-mobile]') as HTMLElement | null;
  expect(editorRoot).not.toBeNull();
  expect(editorRoot?.getAttribute('data-keyboard')).toBe('true');

  const byLabel = (label: string) => document.body.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null;

  // Row 1 (format) and Row 2 (note actions) are both visible and active together
  for (const label of [
    'Casillas',
    'Negrita',
    'Cursiva',
    'Deshacer',
    'Rehacer',
    'Añadir foto',
    'Añadir audio',
    'Recordarme',
    'Personalizar nota',
    'Etiquetas',
    'Archivar',
    'Más opciones',
    'Guardar y volver a notas',
  ]) {
    const btn = byLabel(label);
    expect(btn, `expected button "${label}" to exist`).not.toBeNull();
    expect(btn?.closest('[inert]')).toBeNull();
    expect(btn?.closest('[aria-hidden="true"]')).toBeNull();
  }
  expect(byLabel('Formato')).toBeNull();

  // Focus title while keyboard is open, then tap the orange OK button ONCE
  const titleInput = document.body.querySelector('textarea[aria-label="Título"]') as HTMLTextAreaElement;
  expect(titleInput).not.toBeNull();
  await act(async () => {
    titleInput.focus();
  });

  const okBtn = byLabel('Guardar y volver a notas')!;
  await act(async () => {
    okBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    okBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    okBtn.click();
  });

  expect(useUi.getState().section).toEqual({ kind: 'notes' });
  expect(useUi.getState().query).toBe('');
  expect(useUi.getState().editor === null || useUi.getState().editor?.leaving === true).toBe(true);

  // Wait for the short reduced-motion fade to finish unmounting the editor
  await act(async () => {
    await new Promise((r) => setTimeout(r, 200));
  });
  expect(useUi.getState().editor).toBeNull();
  expect(useNotes.getState().notes[note.id]?.title).toBe('Nota móvil');

  await act(async () => root.unmount());
  container.remove();
});
