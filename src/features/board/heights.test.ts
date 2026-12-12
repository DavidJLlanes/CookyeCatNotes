import { describe, expect, it } from 'vitest';
import { estimateCardHeight, type CardShape } from './heights';

const text: CardShape = {
  titleChars: 20,
  bodyChars: 200,
  blocks: 2,
  audios: 0,
  meta: false,
  hidden: false,
  list: false,
};

describe('altura estimada de una tarjeta', () => {
  it('crece con el texto y se detiene donde la tarjeta recorta', () => {
    const short = estimateCardHeight({ ...text, bodyChars: 40, blocks: 1 }, 220, 'masonry');
    const long = estimateCardHeight({ ...text, bodyChars: 600, blocks: 6 }, 220, 'masonry');
    const huge = estimateCardHeight({ ...text, bodyChars: 1200, blocks: 16 }, 220, 'masonry');
    const huger = estimateCardHeight({ ...text, bodyChars: 9000, blocks: 16 }, 220, 'masonry');
    expect(long).toBeGreaterThan(short);
    expect(huge).toBeGreaterThanOrEqual(long);
    expect(huger).toBe(huge);
  });

  it('la cuadrícula recorta antes que el mosaico', () => {
    const shape = { ...text, bodyChars: 1200, blocks: 16 };
    expect(estimateCardHeight(shape, 220, 'grid')).toBeLessThan(estimateCardHeight(shape, 220, 'masonry'));
  });

  it('una foto, un audio o una nota privada tienen su propia altura', () => {
    const photo = estimateCardHeight({ ...text, photoAspect: 1.5 }, 220, 'masonry');
    expect(photo).toBeGreaterThan(estimateCardHeight(text, 220, 'masonry') - 1);
    expect(estimateCardHeight({ ...text, hidden: true }, 220, 'masonry')).toBe(96);
    expect(estimateCardHeight({ ...text, audios: 1 }, 220, 'masonry')).toBeGreaterThan(
      estimateCardHeight(text, 220, 'masonry'),
    );
  });
});
