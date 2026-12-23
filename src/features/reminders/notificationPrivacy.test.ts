import { describe, expect, it } from 'vitest';
import { createNote } from '@/core/note';
import { reminderWords } from './notifications';
import { setNotificationPrivacy } from './notificationPrivacy';

describe('notifications with an app password', () => {
  it('show neither the title nor the text', () => {
    const note = createNote('n1', 1, { title: 'Médico', text: 'Llevar análisis' });
    setNotificationPrivacy(false);
    expect(reminderWords(note).title).toBe('Médico');
    setNotificationPrivacy(true);
    const words = reminderWords(note);
    expect(words.title).not.toContain('Médico');
    expect(words.body).not.toContain('análisis');
    setNotificationPrivacy(false);
  });
});
