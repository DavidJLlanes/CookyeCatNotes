export async function testBinding(page, check) {
  const button = name => page.getByRole('button', { name, exact: true });
  const book = page.locator('[data-binding]').first();
  await book.waitFor({ timeout: 5000 });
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
