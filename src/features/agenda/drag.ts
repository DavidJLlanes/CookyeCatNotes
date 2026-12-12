import type { DayItem, DayKey } from '@/core/agenda';

/** What travels while an activity is dragged to another day. */
export interface DragItem {
  from: DayKey;
  item: DayItem;
}

const TYPE = 'application/x-cookyecat-activity';

export function startDrag(dt: DataTransfer, drag: DragItem): void {
  dt.setData(TYPE, JSON.stringify(drag));
  dt.setData('text/plain', drag.item.text);
  dt.effectAllowed = 'move';
}

export const hasDrop = (dt: DataTransfer): boolean => dt.types.includes(TYPE);

export function readDrop(dt: DataTransfer): DragItem | null {
  try {
    const raw = dt.getData(TYPE);
    return raw ? (JSON.parse(raw) as DragItem) : null;
  } catch {
    return null;
  }
}
