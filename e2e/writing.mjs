export async function testWriting(page, check) {
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click({ timeout: 5000 });
  const text = page.locator('.ProseMirror').first();
  await text.click();
  await text.locator('p').first().evaluate(p => {
    const range = document.createRange();
    range.selectNodeContents(p);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.waitForFunction(() => window.getSelection()?.toString().includes('Nota desde el móvil'), null, { timeout: 3000 });
  await click('Tintas clásicas');
  await click('Azul real');
  check(await text.locator('[data-writing-ink="royal"]').count() > 0, 'tinta en la selección');
  await text.press('ArrowRight');
  await click('Insertar separador ornamental');
  await text.locator('hr').first().waitFor({ timeout: 4000 });
  await click('Personalizar nota');
  const dialog = page.getByRole('dialog', { name: 'Personalizar nota', exact: true });
  for (const name of ['Escritura', 'Máquina de escribir', 'Cuadrícula', 'Rosetón', 'Inicial capitular', 'Fecha manuscrita', 'Pluma estilográfica']) {
    await dialog.getByRole('button', { name, exact: true }).click({ timeout: 4000 });
  }
  const pad = dialog.getByRole('img', { name: 'Escribir con pluma' });
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 18, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  await click('Deshacer trazo');
  await click('Rehacer trazo');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  check(await page.locator('[data-face="typewriter"][data-ruling="grid"][data-watermark="rosette"][data-cap]').count() > 0,
    'papelería personalizada en el editor');
  check(await page.getByRole('img', { name: 'Escritura a mano' }).first().isVisible(), 'pluma con deshacer y rehacer');
  await click('Guardar y volver a notas');
  await page.reload();
  await page.locator('[data-note-card] [data-inscription]').first().waitFor({ timeout: 8000 });
  check(await page.locator('[data-note-card] [data-writing-ink="royal"]').count() > 0, 'se conserva la tinta al recargar');
}
