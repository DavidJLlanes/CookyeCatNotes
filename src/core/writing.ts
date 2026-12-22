export const inks = {
  royal: 'Azul real', sepia: 'Sepia', charcoal: 'Negro carbón',
  bottle: 'Verde botella', burgundy: 'Burdeos',
} as const;
export type InkName = keyof typeof inks;
export function isInk(value: unknown): value is InkName {
  return typeof value === 'string' && Object.hasOwn(inks, value);
}

export const faces = {
  hand: 'Manuscrita', typewriter: 'Máquina de escribir',
  editorial: 'Editorial clásica', script: 'Caligrafía inglesa',
} as const;
export const rulings = {
  plain: 'Sin pauta', lined: 'Rayado', grid: 'Cuadrícula', dots: 'Puntos', music: 'Pentagramas',
} as const;

export type PenPoint = [x: number, y: number, radius: number];
export interface PenStroke {
  ink: InkName;
  points: PenPoint[];
}

// Separate fields let the note merger reconcile a paper change with an ink edit.
export interface Writing {
  writingInk?: InkName | null;
  typeface?: keyof typeof faces | null;
  ruling?: keyof typeof rulings | null;
  watermark?: 'rosette' | 'diamond' | null;
  dropCap?: boolean;
  dateInscription?: boolean;
  handwriting?: PenStroke[];
}

export function copyWriting(source: Writing): Writing {
  const { writingInk, typeface, ruling, watermark, dropCap, dateInscription, handwriting } = source;
  return { writingInk, typeface, ruling, watermark, dropCap, dateInscription,
    handwriting: handwriting && structuredClone(handwriting) };
}
