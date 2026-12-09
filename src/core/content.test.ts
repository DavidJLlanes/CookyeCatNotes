import { describe, expect, it } from 'vitest';
import { createNote, type RichDoc } from './note';
import { cardAspect, fitWithin } from './media';
import { displayTitle, markedPassages, matchesType, toggleTask } from './content';
import { selectSection } from '@/features/notes/selectors';
import { stackItems } from '@/features/board/stacks';

describe('muro con notas existentes y contenido mixto', () => {
  it('obtiene el título sin modificar una nota antigua y respeta su privacidad', () => {
    const n = createNote('old', 1, { text: 'Primera línea\nMás información' });
    expect(displayTitle(n)).toBe('Primera línea');
    expect(n.title).toBe('');
    expect(displayTitle({ ...n, locked: true })).toBe('Nota privada');
    expect(matchesType({ ...n, locked: true }, 'text')).toBe(false);
  });

  it('marca solamente la casilla anidada elegida sin perder contenido', () => {
    const doc: RichDoc = {
      type: 'doc',
      content: [
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Padre' }] },
                {
                  type: 'taskList',
                  content: [
                    {
                      type: 'taskItem',
                      attrs: { checked: false },
                      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hija' }] }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const next = toggleTask(doc, [0, 0, 1, 0]);
    expect(next.content?.[0]?.content?.[0]?.attrs?.checked).toBe(false);
    expect(next.content?.[0]?.content?.[0]?.content?.[1]?.content?.[0]?.attrs?.checked).toBe(true);
    expect(doc.content?.[0]?.content?.[0]?.content?.[1]?.content?.[0]?.attrs?.checked).toBe(false);
  });

  it('calcula la posición del fragmento subrayado, incluso con emoji', () => {
    const doc: RichDoc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hola 🌄 ' },
            { type: 'text', text: 'Babia', marks: [{ type: 'highlight' }] },
            { type: 'text', text: ' en enero', marks: [{ type: 'underline' }] },
          ],
        },
      ],
    };
    expect(markedPassages(doc)).toEqual([{ from: 9, to: 23, text: 'Babia en enero' }]);
  });

  it('combina etiqueta, tipo y palabras de transcripciones', () => {
    const n = createNote('audio', 1, {
      labels: ['ruta'],
      media: [
        {
          id: 'm',
          mime: 'audio/webm',
          parts: 1,
          kind: 'audio',
          duration: 10,
          peaks: [],
          segments: [{ start: 4, text: 'Volver aquí en enero' }],
        },
      ],
    });
    const result = selectSection({ audio: n }, { kind: 'notes' }, 'AQUI enero', { filter: 'audio', labelId: 'ruta' });
    expect(result.others.map((x) => x.id)).toEqual(['audio']);
    expect(
      selectSection({ audio: { ...n, locked: true } }, { kind: 'notes' }, 'enero', { filter: 'audio' }).others,
    ).toEqual([]);
  });

  it('reconstruye una pila aunque se haya borrado su portada', () => {
    const stack = { id: 'trip', name: 'Viaje', coverId: 'deleted' };
    const a = createNote('a', 1, { stack }),
      b = createNote('b', 2, { stack });
    const collapsed = stackItems([a, b], new Set(), true);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0]?.note.id).toBe('a');
    expect(stackItems([a, b], new Set(['trip']), true)).toHaveLength(3);
    expect(stackItems([a], new Set(), true)[0]?.id).toBe('a');
  });
});

describe('tamaño de las fotos', () => {
  it('reduce sin deformar y nunca amplía', () => {
    expect(fitWithin(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 0, 1600)).toEqual({ width: 1, height: 1 });
  });
  it('en la tarjeta, una foto vertical nunca la convierte en un póster', () => {
    expect(cardAspect(1170, 2532)).toBe(1);
    expect(cardAspect(4000, 1000)).toBe(2);
    expect(cardAspect(1600, 1200)).toBeCloseTo(4 / 3);
  });
});
