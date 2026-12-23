import { NOTE_COLORS, REPEAT_RULES, docToText, type Note, type Reminder, type RichDoc, type RichNode } from './note';

/**
 * Notes come from more places than this device's own editor: a backup file
 * (maybe edited by hand, or written by an older version), and other devices
 * through sync. Every screen assumes the shape in note.ts, so one note with a
 * list that isn't a list or a date that isn't a date used to break the whole
 * app, on every device it reached. Here each field that code relies on is put
 * back into shape; whatever can't be repaired gets its empty value.
 *
 * Returns the very same object when nothing needed fixing (the wall relies on
 * object identity to skip unchanged cards), and null when it isn't a note at
 * all (no id).
 */
export function normalizeNote(raw: unknown): Note | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '') return null;
  const n = raw as unknown as Note & Record<string, unknown>;
  const fix: Record<string, unknown> = {};
  const drop: string[] = [];

  const doc = normalizeDoc(n.doc);
  if (doc !== n.doc) fix.doc = doc;
  if (typeof n.title !== 'string') fix.title = typeof n.title === 'number' ? String(n.title) : '';
  if (typeof n.text !== 'string') fix.text = docToText(doc);
  if (!(NOTE_COLORS as readonly unknown[]).includes(n.color)) fix.color = 'default';
  if (typeof n.pinned !== 'boolean') fix.pinned = n.pinned === 'true' || n.pinned === 1;
  if (typeof n.archived !== 'boolean') fix.archived = n.archived === 'true' || n.archived === 1;
  if (n.trashedAt !== null && !isTime(n.trashedAt)) fix.trashedAt = null;
  const reminder = normalizeReminder(n.reminder);
  if (reminder !== n.reminder) fix.reminder = reminder;
  if (!Array.isArray(n.labels) || n.labels.some((l) => typeof l !== 'string'))
    fix.labels = Array.isArray(n.labels) ? n.labels.filter((l) => typeof l === 'string') : [];
  const updatedAt = isTime(n.updatedAt) ? n.updatedAt : 0;
  if (updatedAt !== n.updatedAt) fix.updatedAt = updatedAt;
  if (!isTime(n.createdAt)) fix.createdAt = updatedAt;
  if (!Number.isFinite(n.order)) fix.order = updatedAt;
  if ('editedAt' in n && n.editedAt !== undefined && !isTime(n.editedAt)) drop.push('editedAt');

  if ('media' in n && n.media !== undefined) {
    const ok = (m: unknown): boolean =>
      isObject(m) && typeof m.id === 'string' && (m.kind === 'photo' || m.kind === 'audio') && Number.isInteger(m.parts) && (m.parts as number) >= 0;
    if (!Array.isArray(n.media)) drop.push('media');
    else if (!n.media.every(ok)) fix.media = n.media.filter(ok);
  }
  if ('handwriting' in n && n.handwriting !== undefined) {
    const ok = (s: unknown): boolean => isObject(s) && Array.isArray(s.points);
    if (!Array.isArray(n.handwriting)) drop.push('handwriting');
    else if (!n.handwriting.every(ok)) fix.handwriting = n.handwriting.filter(ok);
  }
  if ('agenda' in n && n.agenda !== undefined) {
    const agenda = normalizeAgenda(n.agenda);
    if (agenda === null) drop.push('agenda');
    else if (agenda !== n.agenda) fix.agenda = agenda;
  }
  for (const key of ['shop', 'stack'] as const)
    if (key in n && n[key] !== undefined && n[key] !== null && !isObject(n[key])) drop.push(key);

  if (!Object.keys(fix).length && !drop.length) return n;
  const out: Record<string, unknown> = { ...n, ...fix };
  for (const key of drop) delete out[key];
  return out as unknown as Note;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A moment a Date can hold. */
function isTime(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 8.64e15;
}

function normalizeReminder(r: unknown): Reminder | null {
  if (r === null || r === undefined) return null;
  if (!isObject(r) || !isTime(r.at)) return null;
  const repeat = (REPEAT_RULES as readonly unknown[]).includes(r.repeat) ? r.repeat : 'none';
  const firedAt = r.firedAt === null || isTime(r.firedAt) ? r.firedAt : null;
  if (repeat === r.repeat && firedAt === r.firedAt) return r as unknown as Reminder;
  return { ...(r as unknown as Reminder), repeat: repeat as Reminder['repeat'], firedAt: firedAt as number | null };
}

/** Keeps what can be drawn: nodes with a type, children in lists, text as text. */
function normalizeNode(node: unknown): RichNode | null {
  if (!isObject(node) || typeof node.type !== 'string') return null;
  let out = node as unknown as RichNode;
  if ('text' in node && node.text !== undefined && typeof node.text !== 'string') out = { ...out, text: String(node.text) };
  if ('content' in node && node.content !== undefined) {
    const content = normalizeContent(node.content);
    if (content !== node.content) out = { ...out, content };
  }
  if ('marks' in node && node.marks !== undefined && !(Array.isArray(node.marks) && node.marks.every((m) => isObject(m) && typeof m.type === 'string'))) {
    const { marks: _drop, ...rest } = out;
    out = rest;
  }
  return out;
}

function normalizeContent(content: unknown): RichNode[] {
  if (!Array.isArray(content)) return [];
  let changed = false;
  const out: RichNode[] = [];
  for (const child of content) {
    const fixed = normalizeNode(child);
    if (fixed !== child) changed = true;
    if (fixed) out.push(fixed);
  }
  return changed ? out : (content as RichNode[]);
}

function normalizeDoc(doc: unknown): RichDoc {
  if (!isObject(doc) || doc.type !== 'doc') return { type: 'doc', content: [{ type: 'paragraph' }] };
  if (doc.content === undefined) return doc as unknown as RichDoc;
  const content = normalizeContent(doc.content);
  return content === doc.content ? (doc as unknown as RichDoc) : { ...(doc as unknown as RichDoc), content };
}

function normalizeAgenda(agenda: unknown): Note['agenda'] | null {
  if (!isObject(agenda)) return null;
  let out = agenda as NonNullable<Note['agenda']>;
  if ('day' in agenda && agenda.day !== undefined && typeof agenda.day !== 'string') {
    const { day: _drop, ...rest } = out;
    out = rest;
  }
  if ('activities' in agenda && agenda.activities !== undefined) {
    const ok = (a: unknown): boolean => isObject(a) && typeof a.id === 'string' && typeof a.text === 'string';
    if (!Array.isArray(agenda.activities)) out = { ...out, activities: [] };
    else if (!agenda.activities.every(ok)) out = { ...out, activities: agenda.activities.filter(ok) as never };
  }
  if ('skipped' in agenda && agenda.skipped !== undefined) {
    if (!Array.isArray(agenda.skipped) || agenda.skipped.some((s) => typeof s !== 'string'))
      out = { ...out, skipped: Array.isArray(agenda.skipped) ? agenda.skipped.filter((s) => typeof s === 'string') : [] };
  }
  for (const key of ['routine', 'event'] as const)
    if (key in agenda && agenda[key] !== undefined && !isObject(agenda[key])) {
      const { [key]: _drop, ...rest } = out;
      out = rest;
    }
  return out;
}
