import { create } from 'zustand';
import source from './miau.mp4?no-inline';

/** Whether the meowing cat is on screen right now. */
export const useCatShow = create<{ playing: boolean; toggle(): void; stop(): void }>()((set) => ({
  playing: false,
  toggle: () => set((s) => ({ playing: !s.playing })),
  stop: () => set({ playing: false }),
}));

let clip: Promise<string> | null = null;
let ready = '';

/**
 * Downloads the clip whole, once. Safari asks for videos in byte ranges, which
 * the offline cache can't answer; a blob can, so it also works offline.
 */
export function loadClip(): Promise<string> {
  clip ??= fetch(source)
    .then((r) => {
      if (!r.ok) throw new Error(`clip ${r.status}`);
      return r.blob();
    })
    .then((b) => (ready = URL.createObjectURL(b)))
    .catch((e: unknown) => {
      clip = null; // the next tap tries again
      throw e;
    });
  return clip;
}

/** The clip's address when it is already here: play() then runs inside the tap, as iPhone requires for sound. */
export const readyClip = (): string => ready;
