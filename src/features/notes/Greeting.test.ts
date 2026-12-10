import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useNotes } from './notesStore';
import { useSettings } from '@/features/settings/settingsStore';
import { useUi } from '@/features/shell/uiStore';
import { Greeting } from './Greeting';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('renders editorial italic name and interactive today-reminder pill that jumps to reminders', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  useSettings.setState({ name: 'David', sounds: false, haptics: false });
  useUi.getState().setSection({ kind: 'notes' });

  const soon = Date.now() + 60_000;
  const note = useNotes.getState().create({
    title: 'Llamar',
    reminder: { at: soon, repeat: 'none', firedAt: null },
  });

  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(createElement(Greeting));
  });

  const em = container.querySelector('h1 em');
  expect(em?.textContent).toBe('David');

  const pill = container.querySelector('button') as HTMLButtonElement | null;
  expect(pill).not.toBeNull();
  expect(pill?.textContent).toContain('recordatorio hoy');

  await act(async () => {
    pill?.click();
  });
  expect(useUi.getState().section).toEqual({ kind: 'reminders' });

  useNotes.getState().deleteForever([note.id]);
  await act(async () => root.unmount());
  container.remove();
});
