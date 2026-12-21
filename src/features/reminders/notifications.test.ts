import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNote } from '@/core/note';
import { reminderWords, showReminderNotification } from './notifications';

describe('notificaciones', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sin service worker no pasa botones al constructor (lanzaría TypeError)', async () => {
    const made: NotificationOptions[] = [];
    class FakeNotification {
      static permission = 'granted';
      onclick: (() => void) | null = null;
      constructor(_title: string, options: NotificationOptions & { actions?: unknown[] }) {
        if (options.actions?.length) throw new TypeError('actions only for persistent notifications');
        made.push(options);
      }
    }
    vi.stubGlobal('Notification', FakeNotification);
    const note = createNote('n1', 1, { title: 'Llamar', text: 'al dentista' });
    await expect(showReminderNotification(note)).resolves.toBe(true);
    expect(made).toHaveLength(1);
    expect(made[0]?.body).toBe('al dentista');
  });

  it('una nota privada no enseña ni el título ni el texto', () => {
    const words = reminderWords(createNote('n2', 1, { title: 'Secreto', text: 'muy secreto', locked: true }));
    expect(JSON.stringify(words)).not.toMatch(/[Ss]ecreto/);
  });
});
