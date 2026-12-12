/**
 * Three-way merge of two versions of the same note that changed
 * independently (two devices, or this device and a sync that landed while
 * typing). Nothing written on either side is ever dropped:
 *  - a field changed on one side only takes that side's value;
 *  - labels and attachments are merged as sets;
 *  - when title/body changed on both sides, the local text stays in the note
 *    and the remote text is kept in a separate "conflict" copy.
 * Pure and deterministic: no storage, no clock (callers pass `now` / ids).
 */

import type { Attachment } from './media';
import { createNote, type Note } from './note';

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((v, i) => deepEqual(v, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) {
    // A missing key and an explicit `undefined` are the same thing once stored.
    if (!deepEqual(ao[k], bo[k])) return false;
  }
  return true;
}

/** Fields that make up what the person wrote. */
const TEXT_FIELDS = ['title', 'doc'] as const;
/** Never merged field by field: identity and version stamps. */
const SKIP = new Set(['id', 'createdAt', 'updatedAt', 'text', 'title', 'doc', 'labels', 'media']);

function mergeSet<T>(
  base: T[] | undefined,
  local: T[] | undefined,
  remote: T[] | undefined,
  key: (v: T) => string,
): T[] {
  const b = new Set((base ?? []).map(key));
  const l = new Map((local ?? []).map((v) => [key(v), v]));
  const r = new Map((remote ?? []).map((v) => [key(v), v]));
  const out: T[] = [];
  const seen = new Set<string>();
  for (const [k, v] of [...l, ...r]) {
    if (seen.has(k)) continue;
    seen.add(k);
    // Removed on one side (was in base, missing there) and untouched on the other.
    const removed = b.has(k) && (!l.has(k) || !r.has(k));
    if (!removed) out.push(l.get(k) ?? v);
  }
  return out;
}

export interface MergeResult {
  merged: Note;
  /** The remote text when both sides rewrote it; must be saved as a new note. */
  conflict: Note | null;
}

export function mergeNote(
  base: Note | null | undefined,
  local: Note,
  remote: Note,
  opts: { conflictId: string; now: number; conflictSuffix?: string },
): MergeResult {
  const changed = (side: Note, field: keyof Note): boolean => !base || !deepEqual(side[field], base[field]);
  const merged: Note = { ...remote, ...local };
  const record = merged as unknown as Record<string, unknown>;

  // Metadata (colour, pin, archive, trash, reminder, order, stack, lock…).
  const keys = new Set([...Object.keys(local), ...Object.keys(remote)]) as Set<keyof Note>;
  for (const k of keys) {
    if (SKIP.has(k)) continue;
    if (deepEqual(local[k], remote[k])) continue;
    const l = changed(local, k);
    const r = changed(remote, k);
    // One side changed it: that side wins. Both changed: the newer edit wins.
    const useRemote = r && (!l || remote.updatedAt > local.updatedAt);
    record[k] = useRemote ? remote[k] : local[k];
  }

  // Activities of a day page: each side's additions and removals are kept, not one side's whole list.
  if (merged.agenda && (local.agenda?.activities || remote.agenda?.activities)) {
    merged.agenda = {
      ...merged.agenda,
      activities: mergeSet(base?.agenda?.activities, local.agenda?.activities, remote.agenda?.activities, (a) => a.id),
    };
  }
  merged.labels = mergeSet(base?.labels, local.labels, remote.labels, (v) => v);
  const media = mergeSet<Attachment>(base?.media, local.media, remote.media, (m) => m.id);
  if (media.length || local.media || remote.media) merged.media = media;

  // Title and body.
  let conflict: Note | null = null;
  const textDiffers = TEXT_FIELDS.some((f) => !deepEqual(local[f], remote[f]));
  if (textDiffers) {
    const localChanged = TEXT_FIELDS.some((f) => changed(local, f));
    const remoteChanged = TEXT_FIELDS.some((f) => changed(remote, f));
    const take = (src: Note) => {
      merged.title = src.title;
      merged.doc = src.doc;
      merged.text = src.text;
    };
    if (base && localChanged && !remoteChanged) take(local);
    else if (base && remoteChanged && !localChanged) take(remote);
    else {
      // Per field first: title on one side + body on the other is not a conflict.
      const pick = <F extends 'title' | 'doc'>(f: F): Note[F] | null => {
        if (deepEqual(local[f], remote[f])) return local[f];
        if (base && !changed(local, f)) return remote[f];
        if (base && !changed(remote, f)) return local[f];
        return null;
      };
      const title = pick('title');
      const doc = pick('doc');
      if (title !== null && doc !== null) {
        merged.title = title;
        merged.doc = doc;
        merged.text = doc === local.doc ? local.text : remote.text;
      } else {
        take(local);
        conflict = createNote(opts.conflictId, opts.now, {
          ...remote,
          id: opts.conflictId,
          title: `${remote.title || ''}${opts.conflictSuffix ?? ' (otra versión)'}`.trim(),
          pinned: false,
          order: (merged.order ?? opts.now) - 0.5,
          stack: remote.stack ?? null,
          createdAt: opts.now,
          updatedAt: opts.now,
          editedAt: remote.editedAt ?? remote.updatedAt,
        });
      }
    }
  }

  merged.id = local.id;
  merged.createdAt = Math.min(local.createdAt, remote.createdAt);
  merged.updatedAt = Math.max(local.updatedAt, remote.updatedAt, opts.now) + 1;
  const edited = Math.max(local.editedAt ?? 0, remote.editedAt ?? 0);
  if (edited) merged.editedAt = edited;
  return { merged, conflict };
}
