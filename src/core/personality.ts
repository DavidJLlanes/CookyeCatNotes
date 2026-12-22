// Flat optional fields let the existing three-way sync merge each choice separately.
// Missing fields are valid on notes created before these finishes existed.
export interface Personality {
  clip?: 'none' | 'brass' | 'copper' | 'steel';
  tack?: 'porcelain' | 'glass' | 'metal' | null;
  frame?: 'instant' | 'corners' | 'baryta' | null;
  tag?: string;
  tape?: boolean;
  folded?: boolean;
  postcard?: boolean;
  torn?: boolean;
  numbered?: boolean;
}

export function copyPersonality(source: Personality): Personality {
  const { clip, tack, frame, tag, tape, folded, postcard, torn, numbered } = source;
  return { clip, tack, frame, tag, tape, folded, postcard, torn, numbered };
}

// A display reference, not a database key. The same note keeps it across devices.
export function reference(id: string): string {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36).toUpperCase().padStart(7, '0');
}
