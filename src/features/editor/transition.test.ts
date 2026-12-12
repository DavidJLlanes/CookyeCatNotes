import { describe, expect, it } from 'vitest';
import { REST, centred, poseCss } from './transition';

describe('transición de la nota', () => {
  it('describe la pose como una sola transformación', () => {
    expect(poseCss(REST)).toBe('translate(0px, 0px) scale(1, 1)');
    expect(poseCss({ x: 10, y: -4, sx: 0.5, sy: 0.5 })).toBe('translate(10px, -4px) scale(0.5, 0.5)');
  });

  it('reducir alrededor del centro mantiene el centro en su sitio', () => {
    const box = { left: 100, top: 50, width: 400, height: 600 };
    const end = centred(box, REST, 0.5);
    const centreBefore = [box.left + box.width / 2, box.top + box.height / 2];
    const centreAfter = [box.left + end.x + (box.width * end.sx) / 2, box.top + end.y + (box.height * end.sy) / 2];
    expect(centreAfter).toEqual(centreBefore);
  });

  it('parte desde donde está el panel, no desde el reposo', () => {
    const box = { left: 0, top: 0, width: 200, height: 200 };
    const from = { x: 40, y: 60, sx: 0.8, sy: 0.8 };
    const end = centred(box, from, 0.5);
    expect(box.left + end.x + (box.width * end.sx) / 2).toBeCloseTo(box.left + from.x + (box.width * from.sx) / 2);
  });
});
