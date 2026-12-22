export async function testBinding(page, check) {
  const button = name => page.getByRole('button', { name, exact: true });
  const book = page.locator('[data-binding]').first();
  await book.waitFor({ timeout: 5000 });
  const glyph = name => button(name).locator('svg[data-glyph]').getAttribute('data-glyph');
  check(await glyph('Personalizar encuadernación') === 'binder' && await glyph('Eventos') === 'palette',
    'encuadernación y eventos tienen iconos distintos');
  const before = await book.boundingBox();
  await button('Personalizar encuadernación').click({ timeout: 5000 });
  const sheet = page.getByRole('dialog', { name: 'Encuadernación' });
  await sheet.getByRole('button', { name: 'Verde inglés' }).click({ timeout: 4000 });
  await sheet.getByRole('button', { name: 'Plata envejecida' }).click();
  await sheet.getByLabel('Iniciales en oro').fill('djl');
  await sheet.getByRole('button', { name: /^Marcar el/ }).click();
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden', timeout: 4000 });
  await button('Cerrar agenda').click({ timeout: 5000 });
  await page.locator('[data-binding="closed"]').waitFor({ timeout: 3000 });
  check(await book.getByText('DJL', { exact: true }).isVisible(), 'iniciales doradas en la portada');
  const closed = await book.boundingBox();
  check(Math.abs(before.width - closed.width) < 1 && Math.abs(before.height - closed.height) < 1,
    'el broche mantiene el tamaño de la agenda');
  await button('Abrir agenda').click({ timeout: 5000 });
  await page.locator('[data-binding="open"]').waitFor({ timeout: 3000 });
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
