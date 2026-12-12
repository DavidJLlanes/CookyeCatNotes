/** Writes `count` realistic notes straight into the app's IndexedDB (no UI, no sync). */
export async function seedNotes(page, count) {
  await page.evaluate(async (count) => {
    const words = 'nota recordatorio compra reunión café añadir proyecto lista tareas ideas médico viaje presupuesto diseño'.split(' ');
    const rnd = (n) => Math.floor(Math.random() * n);
    const sentence = (len) => Array.from({ length: len }, () => words[rnd(words.length)]).join(' ');
    const colors = ['default', 'mint', 'sky', 'rose', 'sand'];
    const now = Date.now();
    const notes = Array.from({ length: count }, (_, i) => {
      const kind = i % 5;
      const paragraphs = Array.from({ length: 2 + rnd(7) }, () => ({
        type: 'paragraph',
        content: [{ type: 'text', text: sentence(10 + rnd(20)) }],
      }));
      const doc =
        kind === 0
          ? {
              type: 'doc',
              content: [
                {
                  type: 'taskList',
                  content: Array.from({ length: 3 + rnd(5) }, () => ({
                    type: 'taskItem',
                    attrs: { checked: rnd(2) === 1 },
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: sentence(3 + rnd(5)) }] }],
                  })),
                },
              ],
            }
          : { type: 'doc', content: paragraphs };
      const text = JSON.stringify(doc).match(/"text":"([^"]+)"/g)?.map((m) => m.slice(8, -1)).join('\n') ?? '';
      return {
        id: 'seed' + i,
        title: kind === 1 ? '' : 'Nota ' + i + ' ' + sentence(2 + rnd(4)),
        doc,
        text,
        color: colors[rnd(colors.length)],
        pinned: i < 3,
        archived: false,
        trashedAt: null,
        reminder: null,
        labels: [],
        order: now - i,
        createdAt: now - i,
        updatedAt: now - i,
        editedAt: now - i,
      };
    });
    const db = await new Promise((resolve, reject) => {
      const q = indexedDB.open('cookyecatnotes');
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      const store = tx.objectStore('notes');
      notes.forEach((n) => store.put(n));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, count);
}
