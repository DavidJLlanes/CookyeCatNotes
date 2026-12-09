import type { Attachment } from '@/core/media';
import { repository } from '@/data';
import { useNotes } from '@/features/notes/notesStore';
import { useUi } from '@/features/shell/uiStore';
import { feedback } from '@/features/sound/feedback';
import { encodeAsset, preparePhoto } from './assets';
import { dropThumb } from './thumbs';

const noun = (m: Attachment) => (m.kind === 'photo' ? 'Foto' : 'Audio');

/**
 * Removes a photo or recording from a note, with undo. The file is read
 * before it goes (storage drops orphaned files at once), so undo can put it
 * back exactly where it was, annotations and caption included.
 */
export async function removeAttachment(noteId: string, mediaId: string): Promise<void> {
  const store = useNotes.getState();
  const note = store.notes[noteId];
  const index = note?.media?.findIndex((m) => m.id === mediaId) ?? -1;
  if (!note || index < 0 || note.trashedAt !== null) return;
  const media = note.media![index]!;
  await store.flush();
  const blob = await repository.readAsset(media).catch(() => null);
  const current = useNotes.getState().notes[noteId];
  if (!current) return;
  feedback('trash');
  useNotes.getState().update(noteId, { media: current.media?.filter((m) => m.id !== mediaId) });
  if (media.kind === 'photo') void dropThumb(media.id);
  useUi.getState().toast(noun(media) + ' eliminad' + (media.kind === 'photo' ? 'a' : 'o'), {
    label: 'Deshacer',
    run: () => {
      void (async () => {
        const parts = blob ? await encodeAsset(blob, media.id) : [];
        await useNotes.getState().attach(noteId, media, parts, { at: index });
      })().catch(() => useUi.getState().toast('No se pudo recuperar. La nota ya no está disponible.'));
    },
  });
}

/** Swaps a photo for another file in the same place; caption kept, drawings cleared. */
export async function replacePhoto(noteId: string, mediaId: string, file: Blob): Promise<void> {
  const note = useNotes.getState().notes[noteId];
  const old = note?.media?.find((m) => m.id === mediaId);
  if (!note || !old || old.kind !== 'photo') return;
  const prepared = await preparePhoto(file);
  prepared.media.caption = old.caption;
  await useNotes.getState().attach(noteId, prepared.media, prepared.parts, { replace: mediaId });
  void dropThumb(mediaId);
  feedback('pop');
  useUi.getState().toast('Foto sustituida');
}
