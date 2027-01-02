/**
 * End-to-end check of every note option, on a desktop window and an iPhone.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   node e2e/notes-options.mjs            (BASE=http://localhost:4173/notas/)
 *
 * Uses the system's Playwright (NODE_PATH) and Chrome (CHROME=/path) if set.
 * Screenshots go to e2e/out/.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:4173/notas/';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

/** A real PNG photo (portrait, striped) generated on the fly: no binary fixtures in git. */
function makePng(width, height, seed) {
  const crc = (buf) => {
    let c,
      crcVal = ~0;
    for (const b of buf) {
      c = (crcVal ^ b) & 0xff;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcVal = (crcVal >>> 8) ^ c;
    }
    return ~crcVal >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const o = y * (width * 3 + 1) + 1 + x * 3;
      const band = Math.floor((x + seed * 37) / 60) % 2;
      raw[o] = band ? 235 : 40 + seed * 50;
      raw[o + 1] = band ? 140 : 120;
      raw[o + 2] = band ? 60 : 200 - (y * 120) / height;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const PHOTO = OUT + 'photo.png',
  PHOTO2 = OUT + 'photo2.png';
writeFileSync(PHOTO, makePng(2400, 3200, 0));
writeFileSync(PHOTO2, makePng(3000, 2000, 1));

let failures = 0;
const check = (ok, what) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + what);
  if (!ok) failures++;
};

async function dump(page) {
  return page.evaluate(async () => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('cookyecatnotes');
      q.onsuccess = () => r(q.result);
    });
    const all = (s) =>
      new Promise((r) => {
        const q = db.transaction(s).objectStore(s).getAll();
        q.onsuccess = () => r(q.result);
      });
    const notes = await all('notes'),
      parts = await all('mediaParts'),
      labels = await all('labels');
    db.close();
    return { notes, labels, parts: parts.map((p) => ({ assetId: p.assetId, size: p.data.length })) };
  });
}
const settle = (page, ms = 700) => page.waitForTimeout(ms);
async function waitFor(page, fn, what, timeout = 8000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await dump(page);
    if (fn(last)) return last;
    await page.waitForTimeout(250);
  }
  check(false, what + ' (timeout)');
  return last;
}
const byTitle = (s, title) => s.notes.find((n) => n.title === title);

async function open(browser, ctxOpts, safari) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  // Like Safari: the canvas can't write WebP (falls back to PNG).
  if (safari)
    await page.addInitScript(() => {
      const toBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
        return toBlob.call(this, cb, type === 'image/webp' ? 'image/png' : type, q);
      };
    });
  page.on('pageerror', (e) => {
    console.log('  ! page error: ' + e.message);
    failures++;
  });
  await page.addInitScript(() => {
    localStorage.setItem('ccn.lock', JSON.stringify({ v: 1, disabled: true }));
    if (!localStorage.getItem('ccn.settings'))
      localStorage.setItem(
        'ccn.settings',
        JSON.stringify({ state: { onboarded: true, name: 'David', sounds: false }, version: 5 }),
      );
  });
  await page.goto(BASE);
  await settle(page, 2000);
  return { ctx, page };
}

/** The open note (the card itself, grown in place). */
const editorPanel = (page) =>
  page
    .locator('[role=complementary], [role=dialog]')
    .filter({ has: page.getByRole('textbox', { name: 'Título' }) })
    .first();

/** «Listo» on computers; on iPhone the keyboard's own ✓ (the text loses focus). */
async function stopWriting(page, dialog, mobile) {
  if (mobile) await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  else await dialog.getByRole('button', { name: 'Listo' }).click();
  await settle(page, 300);
}

async function editorFlow(page, { mobile, tag }) {
  const dialog = editorPanel(page);
  // --- Create ---------------------------------------------------------------
  if (mobile) await page.getByRole('button', { name: 'Nueva nota' }).first().click();
  else await page.getByText('Escribe una nota…').first().click();
  await settle(page);
  await page.getByRole('textbox', { name: 'Título' }).fill('Alfa ' + tag);
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('Cuerpo de la nota');
  let s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.text === 'Cuerpo de la nota', 'crear nota con texto');
  check(!!byTitle(s, 'Alfa ' + tag), 'crear nota con título y texto');
  // Both rows of icons (format tools on top, note actions underneath) stay
  // visible together at all times, with the orange save-and-home button
  // centered vertically across the two rows.
  const bars = await dialog.locator('[data-writing-tools]').count();
  const casillas = await dialog.locator('[data-writing-tools]').getByRole('button', { name: 'Casillas' }).count();
  const colorVisible = await dialog.getByRole('button', { name: 'Personalizar nota' }).isVisible();
  const formatBox = await dialog.locator('[data-writing-tools]').boundingBox();
  const colorBox = await dialog.getByRole('button', { name: 'Personalizar nota' }).boundingBox();
  const okBox = await dialog.getByRole('button', { name: 'Guardar y volver a notas' }).boundingBox();
  const dockMid = formatBox && colorBox ? (formatBox.y + (colorBox.y + colorBox.height)) / 2 : 0;
  const okMid = okBox ? okBox.y + okBox.height / 2 : -100;
  check(
    bars === 1 && casillas === 1 && colorVisible && Math.abs(dockMid - okMid) <= 2,
    'dos filas de iconos visibles juntas y botón OK centrado (' + Math.round(Math.abs(dockMid - okMid)) + ' px dif)',
  );

  // --- Pin ------------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Fijar' }).click();
  s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.pinned, 'fijar');
  check(byTitle(s, 'Alfa ' + tag)?.pinned, 'fijar desde el editor');

  // --- Color ----------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Personalizar nota' }).click();
  await settle(page, 400);
  await page.getByRole('radio', { name: 'Menta' }).click();
  await page.keyboard.press('Escape');
  s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.color === 'mint', 'color');
  check(byTitle(s, 'Alfa ' + tag)?.color === 'mint', 'cambiar color');

  // --- Labels ---------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Etiquetas' }).click();
  await settle(page, 400);
  await page.getByPlaceholder('Nombre de la etiqueta').fill('Casa ' + tag);
  await page.keyboard.press('Enter');
  await settle(page, 400);
  await page.keyboard.press('Escape');
  s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.labels.length === 1, 'etiqueta');
  check(byTitle(s, 'Alfa ' + tag)?.labels.length === 1, 'crear y poner etiqueta');

  // --- Reminder -------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Recordarme' }).click();
  await settle(page, 400);
  await page.getByText('Mañana', { exact: true }).first().click();
  await settle(page, 300);
  const save = page.getByRole('button', { name: 'Guardar' });
  await save.click({ timeout: 800 }).catch(() => null);
  await settle(page, 400);
  s = await waitFor(page, (s) => !!byTitle(s, 'Alfa ' + tag)?.reminder, 'recordatorio');
  check(!!byTitle(s, 'Alfa ' + tag)?.reminder, 'poner recordatorio');

  // --- Checklist ------------------------------------------------------------
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Casillas' }).first().click();
  await page.keyboard.type('Comprar pan');
  s = await waitFor(page, (s) => JSON.stringify(byTitle(s, 'Alfa ' + tag)?.doc).includes('taskItem'), 'casillas');
  check(JSON.stringify(byTitle(s, 'Alfa ' + tag)?.doc).includes('Comprar pan'), 'lista con casillas');

  // --- Photo: add -----------------------------------------------------------
  await dialog.locator('input[aria-label="Archivo de imagen"]').setInputFiles(PHOTO);
  s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.media?.length === 1, 'añadir foto', 15000);
  const photo = byTitle(s, 'Alfa ' + tag)?.media?.[0];
  check(
    !!photo && Math.max(photo.width, photo.height) === 1200,
    'foto reducida a 1200 px (' + photo?.width + '×' + photo?.height + ')',
  );
  check(photo?.mime === 'image/webp', 'foto en WebP' + (mobile ? ' (Safari simulado: codificador WebAssembly)' : ''));
  const bytes = s.parts.filter((p) => p.assetId === photo?.id).reduce((a, p) => a + p.size, 0);
  check(bytes > 0 && bytes < 900_000, 'foto comprimida (' + Math.round(bytes / 1024) + ' KB en base64)');
  await settle(page, 800);
  await page.screenshot({ path: OUT + tag + '-1-editor-foto.png' });

  // --- Photo: menu → delete → undo ----------------------------------------
  await dialog.getByRole('button', { name: 'Opciones de la foto' }).click();
  await settle(page, 500);
  await page.screenshot({ path: OUT + tag + '-2-menu-foto.png' });
  await page.getByRole('button', { name: 'Eliminar foto' }).click();
  s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.media?.length === 0, 'eliminar foto');
  check(byTitle(s, 'Alfa ' + tag)?.media?.length === 0, 'eliminar foto');
  await page.getByRole('button', { name: 'Deshacer' }).last().click();
  s = await waitFor(page, (s) => byTitle(s, 'Alfa ' + tag)?.media?.length === 1, 'deshacer eliminar foto');
  const back = byTitle(s, 'Alfa ' + tag)?.media?.[0];
  check(
    back?.id === photo?.id && s.parts.some((p) => p.assetId === back?.id),
    'deshacer devuelve la foto con su archivo',
  );

  // --- Photo: replace -------------------------------------------------------
  await settle(page, 400);
  await dialog.getByRole('button', { name: 'Opciones de la foto' }).click();
  await settle(page, 400);
  await page.locator('input[aria-label="Foto nueva"]').setInputFiles(PHOTO2);
  s = await waitFor(
    page,
    (s) => {
      const m = byTitle(s, 'Alfa ' + tag)?.media;
      return m?.length === 1 && m[0].id !== photo?.id;
    },
    'sustituir foto',
    15000,
  );
  const replaced = byTitle(s, 'Alfa ' + tag)?.media?.[0];
  check(replaced && replaced.width > replaced.height, 'sustituir foto (horizontal)');
  check(!s.parts.some((p) => p.assetId === photo?.id), 'la foto sustituida no deja archivos huérfanos');

  // --- Photo: full screen --------------------------------------------------
  await settle(page, 400);
  await dialog.getByRole('button', { name: 'Opciones de la foto' }).click();
  await settle(page, 400);
  await page.getByRole('button', { name: 'Ver a pantalla completa' }).click();
  await settle(page, 500);
  check(
    await page.getByRole('dialog', { name: 'Foto a pantalla completa' }).isVisible(),
    'ver foto a pantalla completa',
  );
  await page.screenshot({ path: OUT + tag + '-3-lightbox.png' });
  await page.getByRole('button', { name: 'Cerrar foto' }).click();
  await settle(page, 400);

  const id = byTitle(s, 'Alfa ' + tag).id;
  // --- Duplicate ------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Más opciones' }).click();
  await settle(page, 400);
  await page.getByRole('button', { name: 'Duplicar' }).click();
  s = await waitFor(page, (s) => s.notes.filter((n) => n.title === 'Alfa ' + tag).length === 2, 'duplicar');
  const copies = s.notes.filter((n) => n.title === 'Alfa ' + tag);
  check(
    copies.length === 2 &&
      copies.every((n) => n.media?.length === 1) &&
      copies[0].media[0].id !== copies[1].media[0].id,
    'duplicar (con su propia foto)',
  );

  // --- Export ---------------------------------------------------------------
  await dialog.getByRole('button', { name: 'Más opciones' }).click();
  await settle(page, 400);
  await page.getByRole('button', { name: 'Compartir o exportar' }).click();
  await page.waitForSelector('[role=dialog] canvas', { timeout: 10000 }).catch(() => null);
  check((await page.locator('[role=dialog] canvas').count()) > 0, 'compartir / exportar desde el editor');
  await page.keyboard.press('Escape');
  await settle(page, 500);

  // --- Close: the card shows a thumbnail, not a poster ---------------------
  await page.keyboard.press('Escape');
  await settle(page, 1200);
  const card = page.locator(`[data-note-id="${id}"]`).first();
  await card
    .locator('[data-photo-thumb] img')
    .first()
    .waitFor({ timeout: 8000 })
    .catch(() => null);
  const imgOk = await card
    .locator('[data-photo-thumb] img')
    .first()
    .evaluate((i) => i.complete && i.naturalWidth > 0)
    .catch(() => false);
  check(imgOk, 'la tarjeta muestra la miniatura de la foto');
  const box = await card.boundingBox();
  const title = await card
    .getByText('Alfa ' + tag)
    .first()
    .isVisible()
    .catch(() => false);
  check(title, 'la tarjeta muestra también el título');
  check(!!box && box.height < 700, 'la tarjeta tiene una altura razonable (' + Math.round(box?.height ?? 0) + ' px)');
  await page.screenshot({ path: OUT + tag + '-4-muro.png' });
  return id;
}

const dialogTasks = (page) => editorPanel(page).getByRole('button', { name: 'Casillas' }).first().click();

/** The title is its own field: writing the text never fills or changes it. */
async function titleFlow(page, { mobile, tag }) {
  if (mobile) await page.getByRole('button', { name: 'Nueva nota' }).first().click();
  else await page.getByText('Escribe una nota…').first().click();
  await settle(page);
  const titleBox = page.getByRole('textbox', { name: 'Título' });
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('Solo texto ' + tag);
  let s = await waitFor(page, (s) => s.notes.some((n) => n.text === 'Solo texto ' + tag), 'nota solo con texto');
  check(
    s.notes.find((n) => n.text === 'Solo texto ' + tag)?.title === '' &&
      (await titleBox.inputValue()) === '' &&
      (await titleBox.getAttribute('placeholder')) === 'Título (opcional)',
    'escribir el texto no rellena el título',
  );
  // The first line is plain text in every moment: it never dresses as the title.
  const look = () =>
    page.evaluate(() => {
      const first = document.querySelector('[role=dialog] .ProseMirror > p');
      const box = document.querySelector('textarea[aria-label="Título"]');
      return { size: getComputedStyle(first).fontSize, title: box.getBoundingClientRect().height };
    });
  const untitled = await look();
  check(untitled.title > 20 && parseFloat(untitled.size) < 20, 'sin título, el texto se ve como texto y el campo sigue a la vista');
  await titleBox.fill('Título propio ' + tag);
  const titled = await look();
  check(titled.size === untitled.size, 'poner título no cambia el aspecto del texto');
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' y más');
  s = await waitFor(page, (s) => byTitle(s, 'Título propio ' + tag)?.text === 'Solo texto ' + tag + ' y más', 'editar texto con título');
  check(
    byTitle(s, 'Título propio ' + tag) && (await titleBox.inputValue()) === 'Título propio ' + tag,
    'editar el texto no cambia el título',
  );
  // Alignment: one button opens the three choices, and the keyboard stays up.
  for (const [name, value] of [['Alinear a la derecha', 'right'], ['Alinear a la izquierda', undefined], ['Centrar', 'center']]) {
    await page.getByRole('button', { name: 'Alinear texto' }).click();
    const box = await page.getByRole('button', { name }).boundingBox();
    const width = page.viewportSize().width;
    check(box && box.x >= 0 && box.x + box.width <= width, name + ': el botón se ve sin desplazar');
    await page.getByRole('button', { name }).click();
    s = await waitFor(page, (s) => byTitle(s, 'Título propio ' + tag)?.doc.content[0].attrs?.textAlign === value, name);
    check(await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')), name + ' sin perder el cursor');
  }
  await page.keyboard.press('Enter');
  await dialogTasks(page);
  await page.keyboard.type('Tarea centrada');
  await settle(page, 400);
  await page.screenshot({ path: OUT + tag + '-5-alinear.png' });
  // One tap on the orange OK button saves the note and returns to the main page,
  // even while the text still has focus.
  await editorPanel(page).getByRole('button', { name: 'Guardar y volver a notas' }).click();
  await settle(page, 900);
  check((await editorPanel(page).count()) === 0, 'un toque en OK guarda y cierra el editor');
  const centred = page.locator('[data-note-card]').filter({ hasText: 'Título propio ' + tag }).first();
  check((await centred.locator('p[style*="center"]').count()) === 2, 'la tarjeta respeta el texto centrado');
  await page.screenshot({ path: OUT + tag + '-6-tarjeta.png' });
}

async function wallFlow(page, { mobile, tag, id }) {
  // --- Archive / undo / unarchive (card on desktop, swipe-less fallback via editor on phone)
  let s;
  if (!mobile) {
    const card = page.locator(`[data-note-id="${id}"]`).first();
    await card.hover();
    await card.getByRole('button', { name: 'Archivar' }).click();
    s = await waitFor(page, (s) => s.notes.find((n) => n.id === id)?.archived, 'archivar desde la tarjeta');
    check(
      s.notes.find((n) => n.id === id)?.archived && !s.notes.find((n) => n.id === id)?.pinned,
      'archivar desde la tarjeta',
    );
    await page.getByRole('button', { name: 'Deshacer' }).last().click();
    s = await waitFor(
      page,
      (s) => !s.notes.find((n) => n.id === id)?.archived && s.notes.find((n) => n.id === id)?.pinned,
      'deshacer archivar',
    );
    check(s.notes.find((n) => n.id === id)?.pinned, 'deshacer archivar vuelve a fijarla');
    if (!s.notes.find((n) => n.id === id)?.pinned)
      console.log(
        JSON.stringify(s.notes.map((n) => [n.title, n.pinned, n.archived])),
        await page.locator('[role=status], [role=alert]').allInnerTexts(),
      );
    await settle(page, 600);
    await card.hover();
    await card.getByRole('button', { name: 'Dejar de fijar' }).click();
    s = await waitFor(page, (s) => !s.notes.find((n) => n.id === id)?.pinned, 'desfijar');
    check(!s.notes.find((n) => n.id === id)?.pinned, 'dejar de fijar desde la tarjeta');
    await settle(page, 600);
    await card.hover();
    await card.getByRole('button', { name: 'Mover a la papelera' }).click();
  } else {
    await page.locator(`[data-note-id="${id}"]`).first().click();
    await settle(page, 900);
    const dialog = editorPanel(page);
    await dialog.getByRole('button', { name: 'Archivar' }).click();
    s = await waitFor(page, (s) => s.notes.find((n) => n.id === id)?.archived, 'archivar desde el editor');
    check(s.notes.find((n) => n.id === id)?.archived, 'archivar desde el editor');
    await settle(page, 900);
    await page.getByRole('button', { name: 'Deshacer' }).last().click();
    s = await waitFor(page, (s) => !s.notes.find((n) => n.id === id)?.archived, 'deshacer archivar');
    check(!s.notes.find((n) => n.id === id)?.archived, 'deshacer archivar');
    await settle(page, 900);
    await page.locator(`[data-note-id="${id}"]`).first().click();
    await settle(page, 900);
    await dialog.getByRole('button', { name: 'Más opciones' }).click();
    await settle(page, 400);
    await page
      .getByRole('dialog', { name: 'Más opciones' })
      .getByRole('button', { name: 'Mover a la papelera' })
      .click();
  }
  s = await waitFor(page, (s) => s.notes.find((n) => n.id === id)?.trashedAt, 'papelera');
  check(!!s.notes.find((n) => n.id === id)?.trashedAt, 'mover a la papelera');
  await settle(page, 900);

  // --- Trash section: restore, then delete forever -------------------------
  if (mobile) {
    // On phones the trash lives in the menu, not the bottom bar.
    await page.getByRole('button', { name: 'Menú' }).first().click();
    await settle(page, 500);
  }
  await page.getByRole('button', { name: 'Papelera' }).first().click();
  await settle(page, 900);
  await page.locator(`[data-note-id="${id}"]`).first().click();
  await settle(page, 900);
  const dialog = editorPanel(page);
  await dialog.getByRole('button', { name: 'Restaurar' }).click();
  s = await waitFor(page, (s) => s.notes.find((n) => n.id === id)?.trashedAt === null, 'restaurar');
  check(s.notes.find((n) => n.id === id)?.trashedAt === null, 'restaurar desde la papelera');
  await settle(page, 900);
  // Trash the duplicate and delete it for good.
  const dup = s.notes.find((n) => n.title === 'Alfa ' + tag && n.id !== id);
  await page.getByRole('button', { name: 'Notas' }).first().click();
  await settle(page, 900);
  await page.locator(`[data-note-id="${dup.id}"]`).first().click();
  await settle(page, 900);
  await dialog.getByRole('button', { name: 'Más opciones' }).click();
  await settle(page, 400);
  await page.getByRole('dialog', { name: 'Más opciones' }).getByRole('button', { name: 'Mover a la papelera' }).click();
  await settle(page, 900);
  if (mobile) {
    // On phones the trash lives in the menu, not the bottom bar.
    await page.getByRole('button', { name: 'Menú' }).first().click();
    await settle(page, 500);
  }
  await page.getByRole('button', { name: 'Papelera' }).first().click();
  await settle(page, 900);
  await page.locator(`[data-note-id="${dup.id}"]`).first().click();
  await settle(page, 900);
  await dialog.getByRole('button', { name: 'Eliminar para siempre' }).click();
  s = await waitFor(page, (s) => !s.notes.some((n) => n.id === dup.id), 'eliminar para siempre', 12000);
  check(!s.notes.some((n) => n.id === dup.id), 'eliminar para siempre (tras el margen de deshacer)');
  check(!s.parts.some((p) => p.assetId === dup.media[0].id), 'eliminar para siempre borra sus archivos');
  await page.getByRole('button', { name: 'Notas' }).first().click();
  await settle(page, 900);
}

async function selectionFlow(page, { tag, mobile }) {
  // A second note to stack with.
  let s;
  await page.evaluate(async (t) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('cookyecatnotes');
      q.onsuccess = () => r(q.result);
    });
    const now = Date.now();
    await new Promise((r) => {
      const tx = db.transaction('notes', 'readwrite');
      tx.objectStore('notes').put({
        id: 'beta-' + t,
        title: 'Beta ' + t,
        doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola' }] }] },
        text: 'Hola',
        color: 'default',
        pinned: false,
        archived: false,
        trashedAt: null,
        reminder: null,
        labels: [],
        order: now,
        createdAt: now,
        updatedAt: now,
      });
      tx.oncomplete = r;
    });
    db.close();
  }, tag);
  await page.reload();
  await settle(page, 2000);
  await page.getByRole('button', { name: mobile ? 'Filtrar y ordenar' : 'Más filtros' }).click();
  await settle(page, 600);
  await page.getByRole('button', { name: 'Seleccionar notas' }).first().click();
  await settle(page, 800);
  await page.locator(`button[aria-label="Seleccionar Alfa ${tag}"]`).click();
  await page.locator(`button[aria-label="Seleccionar Beta ${tag}"]`).click();
  await settle(page, 300);
  const bar = page.getByRole('toolbar', { name: 'Acciones de selección' });
  await bar.getByRole('button', { name: 'Fijar' }).click();
  s = await waitFor(
    page,
    (s) => byTitle(s, 'Beta ' + tag)?.pinned && byTitle(s, 'Alfa ' + tag)?.pinned,
    'fijar selección',
  );
  check(byTitle(s, 'Beta ' + tag)?.pinned, 'selección: fijar');
  await settle(page, 800);
  await page.getByRole('button', { name: mobile ? 'Filtrar y ordenar' : 'Más filtros' }).click();
  await settle(page, 600);
  await page.getByRole('button', { name: 'Seleccionar notas' }).first().click();
  await settle(page, 800);
  await page.locator(`button[aria-label="Seleccionar Alfa ${tag}"]`).click();
  await page.locator(`button[aria-label="Seleccionar Beta ${tag}"]`).click();
  await bar.getByRole('button', { name: 'Crear pila' }).click();
  await settle(page, 500);
  await page.screenshot({ path: OUT + tag + '-5-pila.png' });
  const create = page
    .getByRole('dialog')
    .getByRole('button', { name: /crear|guardar|listo|apilar/i })
    .first();
  await create.click().catch(() => null);
  s = await waitFor(page, (s) => byTitle(s, 'Beta ' + tag)?.stack && byTitle(s, 'Alfa ' + tag)?.stack, 'crear pila');
  check(
    !!byTitle(s, 'Beta ' + tag)?.stack && byTitle(s, 'Beta ' + tag)?.stack?.id === byTitle(s, 'Alfa ' + tag)?.stack?.id,
    'selección: crear pila',
  );
  await settle(page, 600);
  await page.screenshot({ path: OUT + tag + '-6-muro-pila.png' });
}

async function optimizeFlow(page, { tag, mobile }) {
  // An old photo as v1.9.1 and earlier saved it on iPhone: a big PNG.
  const png = (await import('node:fs')).readFileSync(PHOTO).toString('base64');
  await page.evaluate(async ({ t, png }) => {
    const db = await new Promise((r) => { const q = indexedDB.open('cookyecatnotes'); q.onsuccess = () => r(q.result); });
    const now = Date.now(), size = 96 * 1024 * 4 / 3, parts = [];
    for (let i = 0; i * size < png.length; i++) parts.push({ id: 'old_' + i, assetId: 'old-' + t, index: i, data: png.slice(i * size, (i + 1) * size) });
    parts.forEach((p) => (p.id = 'old-' + t + '_' + p.index));
    await new Promise((r) => {
      const tx = db.transaction(['notes', 'mediaParts'], 'readwrite');
      tx.objectStore('notes').put({ id: 'old-' + t, title: 'Antigua ' + t, doc: { type: 'doc', content: [{ type: 'paragraph' }] }, text: '', color: 'default', pinned: false, archived: false, trashedAt: null, reminder: null, labels: [], order: 1, createdAt: 1, updatedAt: 1, editedAt: 1,
        media: [{ id: 'old-' + t, kind: 'photo', mime: 'image/png', parts: parts.length, width: 2400, height: 3200, caption: 'pie', strokes: [{ color: '#f00', width: 0.01, points: [[0.1, 0.1], [0.9, 0.9]] }] }] });
      parts.forEach((p) => tx.objectStore('mediaParts').put(p));
      tx.oncomplete = r;
    });
    db.close();
  }, { t: tag, png });
  await page.reload();
  await settle(page, 2000);
  if (mobile) {
    await page.getByRole('button', { name: 'Menú' }).first().click();
    await settle(page, 600);
  }
  await page.getByRole('button', { name: 'Ajustes' }).first().click();
  await settle(page, 800);
  await page.getByRole('button', { name: 'Optimizar' }).click();
  await settle(page, 300);
  await page.getByRole('button', { name: 'Convertir' }).click();
  let s = await waitFor(page, (s) => s.notes.find((n) => n.id === 'old-' + tag)?.media?.[0]?.mime === 'image/webp', 'optimizar foto antigua', 20000);
  const m = s.notes.find((n) => n.id === 'old-' + tag)?.media?.[0];
  check(m?.mime === 'image/webp' && m.width === 900 && m.height === 1200, 'foto antigua convertida a 1200 px WebP');
  check(m?.caption === 'pie' && m.strokes.length === 1, 'conserva pie de foto y dibujo');
  check(s.parts.some((p) => p.assetId === m?.id) && !s.parts.some((p) => p.assetId === 'old-' + tag), 'archivo nuevo guardado y el antiguo retirado');
  check(s.notes.find((n) => n.id === 'old-' + tag)?.editedAt === 1, 'la nota no cambia de sitio en «recientes»');
  await settle(page, 600);
  await page.screenshot({ path: OUT + tag + '-7-ajustes-fotos.png' });
  check(await page.getByText('Todas tus fotos ya están optimizadas.').isVisible(), 'Ajustes indica que no quedan fotos por optimizar');
}

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
for (const [tag, opts, mobile] of [
  ['escritorio', { viewport: { width: 1280, height: 860 } }, false],
  ['iphone', { ...devices['iPhone 13'] }, true],
]) {
  console.log('\n' + tag);
  const { ctx, page } = await open(browser, opts, mobile);
  try {
    await titleFlow(page, { mobile, tag });
    const id = await editorFlow(page, { mobile, tag });
    await wallFlow(page, { mobile, tag, id });
    if (process.env.ONLY !== 'wall') await selectionFlow(page, { tag, mobile });
    await optimizeFlow(page, { tag, mobile });
  } catch (e) {
    failures++;
    console.log(
      '  ✗ ' + e.message.split('\n').slice(0, 3).join(' | ') + ' @ ' + e.stack.match(/notes-options.mjs:(\d+)/)?.[1],
    );
    await page.screenshot({ path: OUT + tag + '-error.png' });
  }
  await ctx.close();
}
await browser.close();
console.log(failures ? `\n${failures} fallos` : '\nTodo correcto');
process.exit(failures ? 1 : 0);
