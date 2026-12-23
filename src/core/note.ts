import type { Writing } from './writing';
import type { Personality } from './personality';
import type { AgendaMeta } from './agenda';
import type { ShopItem } from './shopping';
/**
 * Domain model. Everything else in the app depends on these types, never the
 * other way round. Keep this file free of React, storage or browser APIs.
 */

import type { Attachment, NoteStack } from './media';

export const NOTE_COLORS = [
  'default',
  'rose',
  'apricot',
  'butter',
  'pistachio',
  'mint',
  'sky',
  'periwinkle',
  'lavender',
  'blush',
  'sand',
  'graphite',
] as const;

export type NoteColor = (typeof NOTE_COLORS)[number];

export const REPEAT_RULES = ['none', 'daily', 'weekly', 'monthly', 'yearly'] as const;
/** Largest "every N": ample for a person (999 days is almost 3 years). */
export const MAX_EVERY = 999;
export type RepeatRule = (typeof REPEAT_RULES)[number];

export interface Reminder {
  /** Epoch ms of the next time the reminder must fire. */
  at: number;
  repeat: RepeatRule;
  /**
   * Repeat every `every` days / weeks / months / years (1 when absent, which
   * is how reminders from before 1.23 and older devices read it).
   */
  every?: number;
  /**
   * Monthly / yearly: the day of the month it was set for (since 1.28), so a
   * reminder on the 31st returns to the 31st after a shorter month.
   */
  monthDay?: number;
  /**
   * Repeating: the time of day it was set for, in minutes after midnight. On
   * the night the clocks go forward 2:30 doesn't exist and becomes 3:30; with
   * this it goes back to 2:30 the next day instead of staying an hour late.
   */
  minute?: number;
  /**
   * Repeating and postponed («Posponer 10 min»): the occurrence of the series
   * it was postponed from. `at` is the postponed time; the series carries on
   * from here, so postponing never moves the later occurrences.
   */
  series?: number;
  /** Epoch ms when the occurrence at `at` was delivered; null while pending. */
  firedAt: number | null;
}

/** ProseMirror / TipTap JSON document. Stored as data, rendered without innerHTML. */
export interface RichDoc {
  type: 'doc';
  content?: RichNode[];
}

export interface RichNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export type NoteBorder = 'gold' | 'metal' | 'die-cut' | 'aged';
export type Paper = 'cotton' | 'recycled' | 'parchment' | 'washi' | 'card';
export type Seal = 'done' | 'important' | 'special' | 'favorite' | 'pending';

export interface Note extends Personality, Writing {
  seal?: Seal | null;
  /** Independent thread colour, keyed by the original ink palette. */
  stitch?: Seal | null;
  paper?: Paper | null;
  border?: NoteBorder | null;
  id: string;
  title: string;
  doc: RichDoc;
  /** Denormalised plain text, used for search and empty checks. */
  text: string;
  color: NoteColor;
  pinned: boolean;
  archived: boolean;
  /** Epoch ms when moved to the trash; null when not trashed. */
  trashedAt: number | null;
  reminder: Reminder | null;
  labels: string[];
  /** Manual sort key; higher comes first. */
  order: number;
  createdAt: number;
  /** Version stamp: bumped on every change (sync and merge rely on it). */
  updatedAt: number;
  /**
   * When the person last changed what the note says (title, body, media, handwriting).
   * Archiving, pinning, moving or undoing never touch it, so "recent" order
   * stays put. Missing on notes saved before v1.6.4: fall back to updatedAt.
   */
  editedAt?: number;
  /** Private note: content hidden until the device owner verifies (Face ID / fingerprint). */
  locked?: boolean;
  media?: Attachment[];
  stack?: NoteStack | null;
  /** Day page or routine of the agenda (see core/agenda.ts). */
  agenda?: AgendaMeta;
  /** A product of the shopping list (see core/shopping.ts). */
  shop?: ShopItem;
}

export interface Label {
  id: string;
  name: string;
  createdAt: number;
}

export type NotePatch = Partial<Omit<Note, 'id' | 'createdAt'>>;

export const EMPTY_DOC: RichDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Like Google Keep: 30 days to change your mind (the server keeps one daily copy on top). */
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function createNote(id: string, now: number, init: Partial<Note> = {}): Note {
  return {
    id,
    title: '',
    doc: EMPTY_DOC,
    text: '',
    color: 'default',
    pinned: false,
    archived: false,
    trashedAt: null,
    reminder: null,
    labels: [],
    order: now,
    createdAt: now,
    updatedAt: now,
    ...init,
  };
}

/**
 * Whether a note is one of the person's notes, as opposed to a record the app
 * keeps as a note so it syncs (an agenda routine, a shopping product).
 */
export function isListedNote(note: Pick<Note, 'agenda' | 'shop'>): boolean {
  return !note.agenda?.routine && !note.agenda?.event && !note.shop;
}

/** Fields whose change counts as editing the note (see `Note.editedAt`). */
export const CONTENT_FIELDS = ['title', 'doc', 'text', 'media', 'handwriting'] as const;

export function editedAt(note: Pick<Note, 'editedAt' | 'updatedAt'>): number {
  return note.editedAt ?? note.updatedAt;
}

export function isNoteEmpty(note: Pick<Note, 'title' | 'text' | 'reminder' | 'doc' | 'media' | 'seal' | 'stitch' | 'handwriting' | 'tag'>): boolean {
  return (
    note.title.trim() === '' &&
    note.text.trim() === '' &&
    !note.seal &&
    !note.stitch &&
    !note.handwriting?.length &&
    !note.tag?.trim() &&
    !note.media?.length &&
    note.reminder === null &&
    !docHasCheckedTasks(note.doc)
  );
}

/** A fresh, untouched checklist (one empty, unticked item) still counts as empty. */
function docHasCheckedTasks(doc: RichDoc): boolean {
  const stack = [...(doc.content ?? [])];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.type === 'taskItem' && node.attrs?.checked) return true;
    if (node.content) stack.push(...node.content);
  }
  return false;
}

/** Extracts readable plain text from a rich document (blocks joined by newlines). */
export function docToText(doc: RichDoc): string {
  const lines: string[] = [];
  const walk = (node: RichNode, out: string[]): void => {
    if (node.text) out.push(node.text);
    node.content?.forEach((child) => walk(child, out));
  };
  const blockTypes = new Set(['paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'taskItem']);
  const visit = (node: RichNode): void => {
    if (blockTypes.has(node.type) && !node.content?.some((c) => blockTypes.has(c.type))) {
      const parts: string[] = [];
      walk(node, parts);
      lines.push(parts.join(''));
      return;
    }
    node.content?.forEach(visit);
  };
  doc.content?.forEach(visit);
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Appends `source` to the end of `target`: its title becomes a bold line,
 * then all of its blocks. Empty paragraphs at the seam are dropped.
 */
export function mergeDocs(target: RichDoc, sourceTitle: string, source: RichDoc): RichDoc {
  const isEmptyPara = (n: RichNode): boolean => n.type === 'paragraph' && !n.content?.length;
  const head = (target.content ?? []).filter((n, i, all) => !(isEmptyPara(n) && i === all.length - 1));
  const title = sourceTitle.trim();
  const tail = (source.content ?? []).filter((n) => !isEmptyPara(n));
  const titleBlock: RichNode[] = title
    ? [{ type: 'paragraph', content: [{ type: 'text', text: title, marks: [{ type: 'bold' }] }] }]
    : [];
  return { type: 'doc', content: [...head, ...titleBlock, ...tail] };
}
