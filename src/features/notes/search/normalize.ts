/** Folds case and accents so «Árbol» matches «arbol». */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** The words of a query, folded. Empty when there is nothing to look for. */
export function queryWords(query: string): string[] {
  const q = normalize(query.trim());
  return q ? q.split(/\s+/) : [];
}
