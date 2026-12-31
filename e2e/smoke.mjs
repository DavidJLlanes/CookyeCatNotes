import { testCatShow } from './cat.mjs';
import { testWriting } from './writing.mjs';
import { testEventBands } from './eventBands.mjs';
import { testBinding, testClosedCover } from './binding.mjs';
/**
 * Smoke test of the built app in a real browser, run by CI on every push and
 * pull request. It covers what unit tests can't see: the app loads without
 * errors, a note survives a reload, the version history, the command palette,
 * the offline notice, and an accessibility scan (axe) of the main screens.
 *
 *   npm run build && npx vite preview --port 4173 --strictPort &
 *   npm run e2e                 (BASE=http://localhost:4173/notas/, CHROME=/path)
 *
 * Exits 1 on any failure; serious or critical axe findings count as failures.
 * Screenshots of failures go to e2e/out/.
 */
import { testDayPen, testDayWriting, testDiaryTwice } from './agendaWriting.mjs';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright-core');
const AXE = require.resolve('axe-core/axe.min.js');
const BASE = process.env.BASE ?? 'http://localhost:4173/notas/';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const CHROME =
  process.env.CHROME ?? ['/usr/bin/google-chrome', '/opt/pw-browsers/chromium', '/usr/bin/chromium'].find((p) => existsSync(p));
const executablePath = CHROME && existsSync(`${CHROME}/chrome-linux64/chrome`) ? `${CHROME}/chrome-linux64/chrome` : CHROME;

let failures = 0;
const check = (ok, what) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + what);
  if (!ok) failures++;
  return ok;
};

async function dumpNotes(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const q = indexedDB.open('cookyecatnotes');
        q.onsuccess = () => {
          const db = q.result;
          const get = db.transaction('notes').objectStore('notes').getAll();
          get.onsuccess = () => {
            db.close();
            resolve(get.result);
          };
        };
      }),
  );
}

async function waitFor(page, fn, what, timeout = 8000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const notes = await dumpNotes(page);
    if (fn(notes)) return notes;
    await page.waitForTimeout(200);
  }
  check(false, what + ' (tiempo agotado)');
  return dumpNotes(page);
}

/** axe on the current screen: serious and critical findings fail, the rest are listed. */
async function scan(page, where) {
  await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(async () => {
    // The ambient/decorative layers are aria-hidden; scan what people use.
    const r = await window.axe.run(document, {
      resultTypes: ['violations'],
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
    });
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
      count: v.nodes.length,
      why: v.nodes[0]?.failureSummary?.split('\n').slice(1, 2).join(' ').trim(),
    }));
  });
  const bad = result.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of result)
    console.log(
      `    ${bad.includes(v) ? '!' : '·'} axe ${v.impact} ${v.id} (${v.count}): ${v.help} → ${v.nodes.join(' | ')}${bad.includes(v) && v.why ? ` (${v.why})` : ''}`,
    );
  check(bad.length === 0, `accesibilidad (axe) en ${where}: ${bad.length} problemas graves`);
}

async function openApp(browser, ctxOpts) {
  const ctx = await browser.newContext({ ...ctxOpts, bypassCSP: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, 'error en la página: ' + e.message));
  await page.addInitScript(() => {
    localStorage.setItem('ccn.lock', JSON.stringify({ v: 1, disabled: true }));
    if (!localStorage.getItem('ccn.settings'))
      localStorage.setItem(
        'ccn.settings',
        JSON.stringify({ state: { onboarded: true, name: 'Prueba', sounds: false, haptics: false }, version: 5 }),
      );
  });
  await page.goto(BASE);
  await page.waitForSelector('main', { timeout: 20000 });
  await page.waitForTimeout(1200);
  return { ctx, page };
}

async function step(page, name, fn) {
  try {
    await fn();
  } catch (e) {
    check(false, `${name}: ${String(e.message).split('\n')[0]}`);
    await page.screenshot({ path: `${OUT}${name.replace(/\W+/g, '-')}.png` }).catch(() => undefined);
  }
}

const editor = (page) => page.locator('.ProseMirror').first();

async function checkSaveButton(page) {
  const button = page.getByRole('button', { name: 'Guardar y volver a notas', exact: true });
  const circular = await button.evaluate((el) => {
    const face = el.getBoundingClientRect();
    const mark = el.querySelector('svg[data-glyph="check"]').getBoundingClientRect();
    return el.offsetWidth === 48 && el.offsetHeight === 48 && getComputedStyle(el).borderRadius === '50%' &&
      Math.abs(face.width - face.height) < 0.5 &&
      Math.abs(mark.left + mark.width / 2 - face.left - face.width / 2) < 1 &&
      Math.abs(mark.top + mark.height / 2 - face.top - face.height / 2) < 1;
  });
  check(circular, 'botón de guardar circular con la marca centrada');
}

async function desktop(browser) {
  console.log('escritorio');
  const { ctx, page } = await openApp(browser, { viewport: { width: 1280, height: 800 } });
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  await page.clock.setFixedTime(t0);

  await step(page, 'muro', () => scan(page, 'el muro vacío'));

  await step(page, 'crear nota', async () => {
    await page.getByText('Escribe una nota…').first().click();
    await editor(page).click();
    await page.keyboard.type('Primera versión de la nota');
    await checkSaveButton(page);
    await waitFor(page, (n) => n.some((x) => x.text === 'Primera versión de la nota'), 'la nota se guarda');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    await page.reload();
    await page.waitForSelector('[data-note-card]', { timeout: 15000 });
    check(
      (await page.locator('[data-note-card]', { hasText: 'Primera versión de la nota' }).count()) === 1,
      'la nota sigue ahí tras recargar',
    );
  });

  await step(page, 'luz del papel', async () => {
    const lit = await page.locator('[data-note-card]').first().evaluate(el => {
      const shadow = getComputedStyle(el).boxShadow;
      return shadow.includes('1px 2px') && shadow.includes('6px 12px');
    });
    check(lit, 'las sombras de la nota siguen el eje de luz');
  });

  await step(page, 'índice y fichero', async () => {
    const mode = name => page.getByRole('button', { name, exact:true }).click({timeout:4000});
    await mode('Índice A–Z');
    await mode('P');
    check(await page.getByRole('region', {name:'Índice A–Z'}).getByText(/Primera versión/).first().isVisible(), 'índice alfabético de notas');
    await mode('Fichero');
    check(await page.getByRole('region', {name:'Fichero'}).getByText(/Primera versión/).first().isVisible(), 'fichas bibliográficas');
    await mode('Muro');
  });

  await step(page, 'historial', async () => {
    await page.locator('[data-note-card]', { hasText: 'Primera versión' }).first().click();
    await editor(page).click();
    await page.keyboard.press('ControlOrMeta+A');
    // Eleven minutes later: a new editing session, so the old words are kept.
    await page.clock.setFixedTime(t0 + 11 * 60_000);
    await page.keyboard.type('Texto reescrito');
    await waitFor(page, (n) => n.some((x) => x.text === 'Texto reescrito'), 'la edición se guarda');
    await page.getByRole('button', { name: 'Más opciones' }).click();
    await page.getByRole('button', { name:'Máquina de escribir', exact:true }).click({timeout:4000});
    await page.getByRole('button', { name: 'Salir de la máquina' }).click({timeout:4000});
    check((await editor(page).innerText()).includes('Texto reescrito'), 'modo máquina conserva el texto');
    await page.getByRole('button', {name:'Recordarme', exact:true}).click({timeout:4000});
    const reminder = page.getByRole('dialog',{ name: 'Recordatorio', exact:true });
    await reminder.locator('input[type="time"]').fill('19:35',{timeout:4000});
    check(await reminder.getByRole('img',{name:'Reloj de bolsillo · 19:35'}).isVisible(), 'reloj de bolsillo sincronizado');
    await page.keyboard.press('Escape');
    await reminder.waitFor({state:'hidden',timeout:4000});
    await page.getByRole('button', { name: 'Más opciones' }).click();
    await page.getByRole('button', { name: 'Versiones anteriores' }).click();
    const dialog = page.getByRole('dialog', { name: 'Versiones anteriores' });
    await dialog.getByText('Primera versión de la nota').first().click();
    await dialog.getByRole('button', { name: 'Restaurar esta versión' }).waitFor({ state: 'visible' });
    await dialog.evaluate(async node => {
      const transitions = node.getAnimations({subtree:true}).filter(a => a.effect?.getTiming().iterations !== Infinity);
      await Promise.allSettled(transitions.map(a => a.finished));
    });
    await scan(page, 'el historial de versiones');
    await dialog.getByRole('button', { name: 'Restaurar esta versión' }).click();
    await waitFor(page, (n) => n.some((x) => x.text === 'Primera versión de la nota'), 'restaurar la versión');
    check((await editor(page).innerText()).includes('Primera versión de la nota'), 'el editor muestra la versión restaurada');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
  });

  await step(page, 'paleta', async () => {
    await page.keyboard.press('ControlOrMeta+K');
    const box = page.getByRole('combobox', { name: /comando/i });
    await box.waitFor({ timeout: 4000 });
    // Let the backdrop finish fading in: mid-fade, axe measures the text behind it at half contrast.
    // A fixed wait wasn't always enough on a busy CI runner: wait for the fade itself to end.
    await page.waitForTimeout(400);
    await page
      .waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 3000 })
      .catch(() => {});
    await scan(page, 'la paleta de comandos');
    await box.fill('agenda');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    check(
      (await page.locator('[aria-current="page"]', { hasText: 'Agenda' }).count()) > 0,
      'Ctrl+K → «agenda» abre la Agenda',
    );
    await scan(page, 'la agenda');
    await step(page, 'encuadernación en PC', () => testBinding(page, check));
    await step(page, 'diario en escritorio', () => testDayWriting(page, check, false));
    await step(page, 'diario en dos pestañas', () => testDiaryTwice(page, check, async (other) => {
      await other.goto(BASE);
      await other.waitForSelector('main', { timeout: 20000 });
      await other.getByRole('button', { name: 'Agenda', exact: true }).first().click({ timeout: 8000 });
    }));
    await step(page, 'calendario perpetuo', async () => {
      await page.getByRole('button', {name:/^Calendario perpetuo/}).first().click({timeout:4000});
      const dial = page.getByRole('dialog',{ name:'Calendario perpetuo' });
      await dial.getByRole('button',{name:'Mes siguiente'}).click({timeout:4000});
      check(await dial.getByRole('spinbutton').count() === 3, 'tres ruedas mecánicas');
      check(await dial.getByText('Diario personal').isVisible(), 'diario con páginas escritas');
      await page.keyboard.press('Escape');
      await dial.waitFor({state:'hidden',timeout:4000});
    });
    await step(page, 'colores en el calendario de eventos', () => testEventBands(page, check));
    await page.keyboard.press('ControlOrMeta+K');
    const finish = () => page.locator('[data-binding="open"]').first().evaluate(book => {
      const css = getComputedStyle(book);
      return [css.getPropertyValue('--leather'), css.getPropertyValue('--hardware')].join('|');
    });
    const plannerFinish = await finish();
    await box.fill('compra');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    await scan(page, 'la lista de la compra');
    const shopping = page.locator('[data-binding="open"][data-top-tabs]');
    await shopping.waitFor({ timeout: 5000 });
    check(await finish() === plannerFinish, 'Compra conserva el cuero y metal de Agenda');
    const lists = shopping.locator('[data-side="top"] [role="tab"]');
    for (const index of [1, 0]) {
      await lists.nth(index).click({ timeout: 4000 });
      const consistent = await shopping.getByRole('tab').evaluateAll(tabs => tabs.length === 6 && tabs.every(tab =>
        getComputedStyle(tab, '::before').borderTopStyle === 'dashed' &&
        getComputedStyle(tab.firstElementChild).backgroundImage.includes('radial-gradient')));
      check(consistent && await lists.nth(index).getAttribute('aria-selected') === 'true',
        'seis pestañas con costura y remache en ' + await lists.nth(index).innerText());
    }
    await page.keyboard.press('ControlOrMeta+K');
    await box.fill('primera');
    check((await page.getByRole('option', { name: /Primera versión/ }).count()) === 1, 'la paleta encuentra la nota');
    await page.keyboard.press('Escape');
  });

  await step(page, 'sin conexion', async () => {
    await ctx.setOffline(true);
    await page.getByRole('status').filter({ hasText: 'Sin conexión' }).waitFor({ timeout: 4000 });
    check(true, 'aviso «Sin conexión» al perder la red');
    await ctx.setOffline(false);
    await page.getByRole('status').filter({ hasText: 'Sin conexión' }).waitFor({ state: 'detached', timeout: 4000 }).catch(() => undefined);
    check((await page.getByText('Sin conexión ·').count()) === 0, 'el aviso se va al volver la red');
  });

  await step(page, 'ajustes', async () => {
    await page.keyboard.press('ControlOrMeta+K');
    await page.getByRole('combobox', { name: /comando/i }).fill('ajustes');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').first().waitFor({ timeout: 4000 });
    await page.waitForTimeout(500);
    await scan(page, 'los ajustes');
    const paperFinish = await page.locator('[role="dialog"][data-paper]').first().evaluate(panel => {
      const root = document.documentElement;
      const previous = root.dataset.theme;
      try {
        return ['light', 'dark'].every(theme => {
          root.dataset.theme = theme;
          return getComputedStyle(panel).getPropertyValue('--enamel').includes('#fff4dc');
        });
      } finally {
        if (previous) root.dataset.theme = previous;
        else delete root.dataset.theme;
      }
    });
    check(paperFinish, 'botones de marfil en los ajustes de papel en ambos temas');
    const glass = page.getByRole('switch', { name: 'Cristal líquido', exact: true });
    const finish = () => glass.evaluate(el => getComputedStyle(el.closest('[role="dialog"]')).backgroundImage);
    const original = await finish();
    await glass.click();
    await page.waitForSelector('html[data-liquid]');
    check(await page.evaluate(() => JSON.parse(localStorage.getItem('ccn.settings')).state.liquidGlass), 'guarda el cristal');
    check(await finish() !== original, 'cambia el acabado de los ajustes');
    await glass.click();
    await page.waitForSelector('html:not([data-liquid])');
    check(await finish() === original, 'recupera el acabado clásico');
  });
  await step(page, 'tipografía por secciones', async () => {
    await page.goto(BASE);
    const family = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).fontFamily, sel);
    await page.getByRole('button', { name: 'Ajustes', exact: true }).first().click();
    const areas = page.getByRole('group', { name: 'Sección', exact: true });
    const pick = async (area, font) => {
      await areas.getByRole('button', { name: area, exact: true }).click();
      await page.getByRole('radio', { name: font, exact: true }).click();
    };
    const names = await page.getByRole('radiogroup', { name: /^Tipografía de/ }).getByRole('radio').evaluateAll((all) =>
      all.map((el) => getComputedStyle(el).fontFamily.split(',')[0]));
    check(names.length === 18 && new Set(names).size >= 17, 'cada nombre se escribe con su tipografía');
    await pick('Notas', 'Lora');
    await pick('Agenda', 'Courier Prime');
    await page.keyboard.press('Escape');
    check((await family('main')).includes('Lora'), 'las notas cambian de tipografía');
    check((await family('aside')).includes('Jakarta'), 'el menú conserva la suya');
    await page.goto(BASE + '?section=agenda');
    await page.waitForSelector('html[data-font="courier"]', { timeout: 8000 });
    check((await family('main')).includes('Courier'), 'la agenda usa la suya tras recargar');
    await page.getByRole('button', { name: 'Ajustes', exact: true }).first().click();
    await pick('Toda la web', 'Original');
    await page.waitForSelector('html[data-font="original"]');
    await page.keyboard.press('Escape');
  });
  await step(page, 'gato que maúlla', async () => {
    await page.goto(BASE);
    await testCatShow(page, check, BASE);
  });
  await ctx.close();
}

async function phone(browser) {
  console.log('móvil');
  const { ctx, page } = await openApp(browser, devices['iPhone 13']);
  await step(page, 'movil muro', () => scan(page, 'el muro en el móvil'));
  await step(page, 'movil nota', async () => {
    await page.getByRole('button', { name: 'Nueva nota' }).first().click();
    await editor(page).click();
    await page.keyboard.type('Nota desde el móvil');
    await waitFor(page, (n) => n.some((x) => x.text === 'Nota desde el móvil'), 'crear nota en el móvil');
    await checkSaveButton(page);
    await scan(page, 'el editor en el móvil');
  });
  await step(page, 'escritura y papelería', () => testWriting(page, check));
  // Opened straight into a note: the home-screen shortcut and a tapped reminder.
  await step(page, 'abrir la app en una nota', async () => {
    await page.goto(BASE + '?new=1');
    await page.locator('.ProseMirror:focus').waitFor({ timeout: 8000 });
    await page.keyboard.type('Desde el atajo');
    const all = await waitFor(page, (n) => n.some((x) => x.text === 'Desde el atajo'), 'el atajo «Nueva nota» abre la app y guarda');
    const id = all?.find((x) => x.text === 'Desde el atajo')?.id;
    if (!id) return;
    await page.goto(BASE + '?note=' + id);
    await page.locator('.ProseMirror').waitFor({ timeout: 8000 });
    check((await editor(page).innerText()).includes('Desde el atajo'), 'tocar un aviso con la app cerrada abre su nota');
  });
  await step(page, 'tinta y cosido independientes', async () => {
    const trigger = page.getByRole('button', { name: 'Personalizar nota', exact: true });
    const decorate = async (...choices) => {
      await trigger.click({ timeout: 5000 });
      const tray = page.getByRole('dialog', { name: 'Personalizar nota', exact: true });
      for (const name of choices) {
        console.log('    · Personalizar nota → ' + name);
        await tray.getByRole('button', { name, exact: true }).click({ timeout: 4000 });
      }
      await page.keyboard.press('Escape');
      await tray.waitFor({ state: 'hidden', timeout: 4000 });
    };
    const saved = (seal, stitch, description) => waitFor(page, notes => notes.some(n =>
      n.text === 'Desde el atajo' && (n.seal ?? null) === seal && (n.stitch ?? null) === stitch), description);
    await decorate('Borde', 'Cosido', 'Verde bosque');
    await saved(null, 'done', 'cosido sin sello');
    await decorate('Sello', 'Importante');
    await saved('important', 'done', 'tinta y cosido de colores distintos');
    const marked = (await dumpNotes(page)).find(n => n.text === 'Desde el atajo');
    await page.goto(BASE + '?note=' + marked.id);
    await page.waitForSelector('[data-place="editor"][data-stamp="important"] img', { timeout: 8000 });
    check(await page.locator('[role="dialog"] [data-stitch="done"]').first().isVisible(), 'el cosido se conserva al recargar');
    await decorate('Borde', 'Sin borde');
    await saved('important', null, 'quitar el hilo conserva la tinta');
    await decorate('Sello', 'Sin sello', 'Borde', 'Cosido', 'Azul petróleo');
    await saved(null, 'pending', 'retirar el sello y elegir otro hilo');
    const evenStitch = async (container) => {
      const seam = page.locator(container + ' > [data-stitch="pending"]').first();
      await seam.waitFor({ timeout: 5000 });
      return seam.evaluate(svg => {
        const path = svg.querySelector('path');
        const radius = parseFloat(getComputedStyle(svg.parentElement).borderTopLeftRadius);
        const start = path.getPointAtLength(0);
        const arc = path.getPointAtLength(path.getTotalLength() - (radius - start.y) * Math.PI / 4);
        const gap = radius - Math.hypot(radius - arc.x, radius - arc.y);
        return start.y > 0 && Math.abs(start.y - gap) < .15;
      });
    };
    check(await evenStitch('[role="dialog"]'), 'el hilo mantiene el margen en la curva del editor');
    await page.getByRole('button', { name: 'Guardar y volver a notas' }).click({ timeout: 5000 });
    await page.locator('[data-mark="saved"]').waitFor({ timeout: 4000 });
    check(await evenStitch('[data-note-card]'), 'el cosido se adapta al radio de la tarjeta');
  });
  // Report frame cadence on real card transitions. Runner load varies, so
  // check navigation here and report timing rather than gating on a fixed Hz.
  await step(page, 'transición de nota en móvil', async () => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem('ccn.settings'));
      settings.state.reducedMotion = false;
      localStorage.setItem('ccn.settings', JSON.stringify(settings));
    });
    await page.goto(BASE);
    const card = page.locator('[data-note-card]').filter({ hasText: 'Desde el atajo' }).first();
    await card.waitFor({ timeout: 8000 });
    await page.waitForTimeout(650);
    const measure = async (label, action) => {
      await page.evaluate(() => {
        const times = [];
        window.noteFrames = times;
        const sample = t => {
          if (window.noteFrames !== times) return;
          times.push(t);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      await action();
      const stats = await page.evaluate(() => {
        const times = window.noteFrames;
        delete window.noteFrames;
        const gaps = times.slice(1).map((t, i) => t - times[i]);
        return { frames: times.length, fps: Math.round(1000 * gaps.length / (times.at(-1) - times[0])),
          over25ms: gaps.filter(dt => dt > 25).length, longest: Math.round(Math.max(...gaps)) };
      });
      console.log('    · Cadencia', label, stats);
    };
    await card.tap({timeout:4000});
    await page.getByRole('button',{name:'Personalizar nota',exact:true}).click({timeout:5000});
    const tray = page.getByRole('dialog',{name:'Personalizar nota',exact:true});
    const press = name => tray.getByRole('button',{name,exact:true}).click({timeout:4000});
    await tray.locator('[role=radio][aria-checked=false]').first().click({timeout:4000});
    await press('Sello');
    await measure('estampar',async () => {
      await press('Favorito');
      await tray.locator('[data-stamp="favorite"]').waitFor({timeout:3000});
      await page.waitForTimeout(710);
    });
    await press('Borde');
    await measure('coser',async () => {
      await press('Verde bosque');
      await tray.locator('[data-stitch=done] mask path').first().waitFor({state:'attached',timeout:3000});
      await page.waitForTimeout(1050);
    });
    await page.keyboard.press('Escape');
    await tray.waitFor({state:'hidden',timeout:4000});
    await page.keyboard.press('Escape');
    await editor(page).waitFor({state:'detached',timeout:4000});
    for (let i = 0; i < 3; i++) {
      await measure('abrir', async () => {
        await card.tap({ timeout: 4000 });
        await editor(page).waitFor({ timeout: 4000 });
        await page.evaluate(() => Promise.all(document.querySelector('[role="dialog"]').getAnimations().map(a => a.finished.catch(() => {}))));
      });
      await measure('cerrar', async () => {
        await page.keyboard.press('Escape');
        await editor(page).waitFor({ state: 'detached', timeout: 4000 });
      });
      await page.waitForTimeout(200);
    }
    for (const [destination, direction] of [['archive',1], ['trash',-1]]) {
      await card.waitFor({timeout:4000});
      await measure(destination, async () => {
        await card.evaluate((node, dir) => {
          const box = node.getBoundingClientRect();
          for (const type of ['pointerdown','pointermove','pointerup']) {
            node.dispatchEvent(new PointerEvent(type, {
              pointerId:21, isPrimary:true, pointerType:'touch', button:0, bubbles:true,
              clientX:box.left + box.width/2 + (type === 'pointerdown' ? 0 : dir*box.width*.7),
              clientY:box.top + box.height/2,
            }));
          }
        },direction);
        const copy = page.locator('[data-destination="' + destination + '"]').first();
        await copy.waitFor({state:'attached',timeout:3000});
        const start = await page.evaluate(() => performance.now());
        await copy.waitFor({state:'detached',timeout:3000});
        check(await page.evaluate(() => performance.now()) - start > 440, 'salida completa de ' + destination);
      });
      await page.getByRole('button',{name:'Deshacer',exact:true}).last().click({timeout:4000});
      await card.waitFor({timeout:4000});
      await page.waitForTimeout(600);
      check(true, 'deshacer tras la animación de ' + destination);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });
  await step(page, 'cristal y tema móvil', async () => {
    await page.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem('ccn.settings'));
      Object.assign(settings.state, { liquidGlass: true, theme: 'light', reducedMotion: true });
      localStorage.setItem('ccn.settings', JSON.stringify(settings));
    });
    await page.goto(BASE);
    const input = page.locator('html[data-liquid] header input[type="search"]').first();
    await input.waitFor({ timeout: 8000 });
    const shadow = () => input.evaluate(el => getComputedStyle(el.closest('label').parentElement).boxShadow);
    const original = await shadow();
    const toggle = page.locator('header button:has(span[data-theme])').first();
    for (const theme of ['dark', 'light']) {
      await toggle.tap();
      await page.waitForSelector('html[data-theme="' + theme + '"]', { timeout: 4000 });
    }
    await toggle.focus();
    await page.waitForTimeout(400);
    check(await shadow() === original, 'volver al tema claro no deja un borde en la barra');
    await input.focus();
    await page.waitForTimeout(400);
    check(await shadow() !== original, 'el buscador conserva el indicador de foco');
  });
  await step(page, 'escritura en la agenda móvil', async () => {
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Agenda', exact: true }).last().tap({ timeout: 7000 });
    await step(page, 'encuadernación móvil', () => testBinding(page, check));
    await testDayWriting(page, check, true);
    await step(page, 'pluma en la agenda', () => testDayPen(page, check));
  });
  await step(page, 'portada permanente', () => testClosedCover(page, check));
  await step(page, 'gato que maúlla en móvil', async () => {
    await page.goto(BASE);
    await testCatShow(page, check, BASE);
  });
  await ctx.close();
}

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
try {
  await desktop(browser);
  await phone(browser);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} fallos` : '\nTodo bien');
process.exit(failures ? 1 : 0);
