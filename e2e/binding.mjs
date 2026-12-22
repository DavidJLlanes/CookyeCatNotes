export async function testBinding(page, check) {
  const button = name => page.getByRole('button', { name, exact: true });
  const book = page.locator('[data-binding]').first();
  await book.waitFor({ timeout: 5000 });
  const glyph = name => button(name).locator('svg[data-glyph]').getAttribute('data-glyph');
  check(await glyph('Personalizar encuadernación') === 'binder' && await glyph('Eventos') === 'palette',
    'encuadernación y eventos tienen iconos distintos');
  const before = await book.boundingBox();
  const shadows = await book.locator('[data-jaw]').first().evaluate(jaw => {
    const art = jaw.closest('svg');
    return Array.from(art.querySelectorAll('defs path')).some(path => getComputedStyle(path).translate === '2px 4px');
  });
  check(shadows, 'la luz de las anillas sigue la dirección del papel');
  await button('Personalizar encuadernación').click({ timeout: 5000 });
  const sheet = page.getByRole('dialog', { name: 'Encuadernación' });
  await sheet.getByRole('button', { name: 'Verde inglés' }).click({ timeout: 4000 });
  await sheet.getByRole('button', { name: 'Plata envejecida' }).click();
  await sheet.getByLabel('Iniciales en oro').fill('djl');
  await sheet.getByRole('button', { name: /^Marcar el/ }).click();
  await sheet.getByRole('button', {name:'Bajar Agenda',exact:true}).click({timeout:4000});
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden', timeout: 4000 });
  check(await book.locator('[role="tab"]').nth(1).innerText().then(s => s.toLowerCase().includes('agenda')),
    'nuevo orden de separadores');
  check(await book.locator('[data-jaw]').count() === 12, 'seis anillas con dos mitades');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await button('Cerrar agenda').click({ timeout: 5000 });
  await page.locator('[data-binding="closed"]').waitFor({ timeout: 3000 });
  check(await book.getByText('DJL', { exact: true }).isVisible(), 'iniciales doradas en la portada');
  const closed = await book.boundingBox();
  check(Math.abs(before.width - closed.width) < 1 && Math.abs(before.height - closed.height) < 1,
    'el broche mantiene el tamaño de la agenda');
  const desktop = await book.evaluate(el => el.hasAttribute('data-spread'));
  const front = book.locator('[data-book-front]');
  const face = await front.boundingBox();
  const hasGlow = () => book.evaluate(el => getComputedStyle(el, '::before').content !== 'none');
  check(await hasGlow() === !desktop, 'iluminación de fondo solo en una hoja');
  if (desktop) {
    check(Math.abs(face.width / face.height - 0.6) < 0.01 &&
      Math.abs(face.x + face.width / 2 - closed.x - closed.width / 2 - 40) < 2,
      'portada vertical centrada en el espacio de la agenda y sus pestañas');
    check(!await book.locator('[data-book-spread]').isVisible(), 'sin hojas visibles al cerrar');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  } else {
    check(Math.abs(face.width - closed.width) < 1, 'portada móvil conserva el ancho original');
  }
  await button('Abrir agenda').click({ timeout: 5000 });
  if (desktop) {
    const turn = await front.evaluate(el => {
      const root = el.parentElement;
      if (getComputedStyle(root, '::before').content !== 'none') return null;
      const base = root.querySelector('[data-book-spread]');
      const inside = root.querySelector('[data-book-reverse]');
      if (!inside || !inside.inert) return null;
      const animations = [el, base, inside].map(node => node.getAnimations()[0]);
      const at = fraction => {
        for (const animation of animations) {
          animation.currentTime = Number(animation.effect.getTiming().duration) * fraction;
        }
        const rect = el.getBoundingClientRect();
        const table = base.getBoundingClientRect();
        const hinge = table.left + table.width / 2;
        const angle = new DOMMatrix(getComputedStyle(el).transform).m11;
        const back = new DOMMatrix(getComputedStyle(inside).transform).m11;
        return { angle, back, edge: angle > 0 ? rect.right : rect.left,
          gap: Math.abs(hinge - (angle > 0 ? rect.left : rect.right)) };
      };
      return [at(0), at(.30), at(.64), at(.85)];
    }, null, { timeout: 1500 });
    check(turn?.every(frame => frame.gap < 2), 'la portada sigue unida al eje de las anillas');
    check(turn && turn[0].angle > 0 && turn[0].back < 0 && turn[3].angle < 0 &&
      turn[3].back > 0 && turn[3].edge < turn[0].edge - face.width,
      'la tapa gira hacia la izquierda y muestra el interior al pasar de canto');
  }
  await page.locator('[data-binding="open"]').waitFor({ timeout: 3000 });
  if (desktop) {
    await testFoldedPaper(book, check);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    check(!await hasGlow(), 'fondo de escritorio sin halo al terminar la apertura');
    const spread = await book.locator('[data-book-spread]').boundingBox();
    check(Math.abs(spread.width - before.width) < 1, 'doble página a su ancho original');
  }
  check(await book.getByRole('tab').count() === 4, 'cuatro separadores de cuero');
  await page.getByRole('button', { name: /^Ir al marcapáginas/ }).click({ timeout: 4000 });
  await page.locator('[data-agenda-day]').first().waitFor({ timeout: 4000 });
}

export async function testClosedCover(page, check) {
  const personal = page.getByRole('button', { name: 'Personalizar encuadernación' });
  await page.setViewportSize({ width: 390, height: 844 });
  await personal.click({ timeout: 5000 });
  await page.getByRole('switch', { name: 'Entrar con la agenda cerrada' }).click({ timeout: 4000 });
  await page.reload();
  await page.getByRole('button', { name: 'Agenda', exact: true }).last().tap({ timeout: 8000 });
  const closed = page.locator('[data-binding="closed"]');
  await closed.waitFor({ timeout: 5000 });
  check(await closed.getByText('DJL', { exact: true }).isVisible(), 'recupera la portada cerrada y el grabado tras recargar');
  await page.getByRole('button', { name: 'Abrir agenda', exact: true }).tap({ timeout: 4000 });
  const book = page.locator('[data-binding="open"]');
  await book.waitFor({ timeout: 4000 });
  for (const [width, height] of [[320, 568], [768, 1024], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const tabs = document.querySelectorAll('[data-binding="open"] [role="tab"]');
      const buckle = document.querySelector('[aria-label="Cerrar agenda"]')?.getBoundingClientRect();
      return buckle && tabs.length === 4 && [...tabs].every(tab => {
        const r = tab.getBoundingClientRect();
        return r.right <= innerWidth && (r.bottom <= buckle.top || r.top >= buckle.bottom);
      });
    }, null, { timeout: 3500 });
    check(true, 'separadores y broche sin solaparse en ' + width + '×' + height);
  }
}

// Lift the outer corner and measure in page coordinates, before the fold's
// transforms. The printed frame and the text must share a full leaf.
async function testFoldedPaper(book, check) {
  const corner = async inset => book.locator('[data-role="solo"], [data-role="top"]').first().evaluate((sheet, inset) => {
    const rect = sheet.parentElement.getBoundingClientRect();
    sheet.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, pointerType: 'mouse', clientX: rect.right - inset, clientY: rect.bottom - inset,
    }));
  }, inset);
  await corner(25);
  const flap = book.locator('[data-flap]');
  await flap.waitFor({ state: 'attached', timeout: 3000 });
  const covered = await flap.evaluate(el => {
    const paper = el.querySelector('[data-side="left"]');
    const page = el.querySelector('[data-mode] > section');
    const layer = el.closest('[data-turn-layer]');
    const rings = layer?.previousElementSibling;
    return layer && rings && Number(getComputedStyle(layer).zIndex) > Number(getComputedStyle(rings).zIndex) &&
      Math.abs(layer.offsetHeight - el.offsetHeight) <= 1 &&
      paper && page && el.offsetWidth > 0 &&
      Math.abs(paper.offsetWidth - el.offsetWidth) <= 1 &&
      Math.abs(paper.offsetWidth - page.offsetWidth) <= 1;
  });
  check(covered, 'el reverso cubre la hoja y pasa por encima de las anillas');
  await flap.evaluate(el => new Promise(resolve => {
    const settled = () => el.getAnimations().length ? requestAnimationFrame(settled) : resolve(true);
    settled();
  }), null, { timeout: 3000 });
  await corner(150);
  await flap.waitFor({ state: 'detached', timeout: 3000 });
}
