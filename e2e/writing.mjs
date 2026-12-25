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
  await dialog.getByRole('button', { name: 'Deshacer', exact: true }).click();
  await dialog.getByRole('button', { name: 'Rehacer', exact: true }).click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  check(await page.locator('[data-face="typewriter"][data-ruling="grid"][data-watermark="rosette"][data-cap]').count() > 0,
    'papelería personalizada en el editor');
  check(await page.getByRole('img', { name: 'Escritura a mano' }).first().isVisible(), 'pluma con deshacer y rehacer');
  await testEraser(page, check);
  await click('Guardar y volver a notas');
  await page.reload();
  await page.locator('[data-note-card] [data-inscription]').first().waitFor({ timeout: 8000 });
  check(await page.locator('[data-note-card] [data-writing-ink="royal"]').count() > 0, 'se conserva la tinta al recargar');
}

/** Pressing a drawing on its own page opens the pen with the eraser ready. */
async function testEraser(page, check) {
  const drawing = page.getByRole('button', { name: 'Editar o borrar el dibujo' });
  await drawing.click({ timeout: 4000 });
  const sheet = page.getByRole('dialog', { name: 'Escritura a mano' });
  const pad = sheet.getByRole('img', { name: 'Borrar trazos' });
  await pad.waitFor({ timeout: 4000 });
  await page.waitForTimeout(600);
  const strokes = () => sheet.locator('svg[role="img"] path[d]').count();
  const box = await pad.boundingBox();
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.9);
  check(await strokes() === 1, 'la goma no borra al tocar lejos del trazo');
  await page.mouse.click(box.x + box.width / 4 + 9, box.y + box.height / 4 + 12);
  check(await strokes() === 0, 'la goma borra el trazo que se toca');
  await sheet.getByRole('button', { name: 'Deshacer', exact: true }).click();
  check(await strokes() === 1, 'deshacer recupera el trazo borrado');
  await sheet.getByRole('button', { name: 'Borrar todo', exact: true }).click();
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden', timeout: 4000 });
  check(await drawing.count() === 0, 'el dibujo desaparece de la nota');
}
