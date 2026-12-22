// Emulate the visible rectangle independently of CSS viewport units, like
// Safari panning the page above a keyboard and the QuickType strip.
async function keyboard(page, height, top = 0) {
  await page.evaluate(([height, top]) => {
    const vv = window.visualViewport;
    for (const [key, value] of Object.entries({ height, offsetTop: top })) {
      if (height) Object.defineProperty(vv, key, { configurable: true, value });
      else delete vv[key];
    }
    vv.dispatchEvent(new Event('resize'));
    vv.dispatchEvent(new Event('scroll'));
  }, [height, top]);
}

export async function testDayWriting(page, check, phone) {
  await page.getByRole('radio', { name: 'Día', exact: true }).click({ timeout: 5000 });
  const pages = page.locator('[data-agenda-day]:visible');
  const day = pages.last();
  const write = day.getByRole('button', { name: 'Escribir en el diario' });
  await write.waitFor({ timeout: 5000 });
  if (phone) {
    const field = day.locator('form input:not([type])').last();
    await field.tap({ timeout: 4000 });
    await keyboard(page, 342, 48);
    await page.keyboard.type('Visitar el museo');
    await page.waitForFunction(() => {
      const field = document.activeElement?.getBoundingClientRect();
      return field && field.top >= 48 && field.bottom <= 390 && document.documentElement.dataset.agendaWriting === 'activity';
    }, null, { timeout: 3500 });
    await page.keyboard.press('Enter');
    await day.getByText('Visitar el museo', { exact: true }).first().waitFor({ timeout: 3500 });
    await field.blur();
    await keyboard(page, null);
    await page.waitForSelector('html:not([data-agenda-writing])', { timeout: 2500 });
    await day.getByText('Visitar el museo', { exact: true }).first().tap();
    const editing = day.locator('li input:focus');
    await editing.fill('Visitar el museo de arte', { timeout: 4000 });
    await editing.press('Enter');
    await page.waitForSelector('html:not([data-agenda-writing])', { timeout: 2500 });
    check(await day.getByText('Visitar el museo de arte', { exact: true }).isVisible(), 'edita y cierra una actividad');
  }
  const count = await pages.count();
  const key = await day.getAttribute('data-agenda-day');
  await write.click({ timeout: 5000 });
  const active = page.locator('[data-writing-page]');
  await active.locator('.ProseMirror:focus').waitFor({ timeout: 4000 });
  const done = active.getByRole('button', { name: 'Guardar y volver a la agenda' });
  check(await done.evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(255, 244, 220)'),
    'Listo tiene un fondo marfil sobre el papel');
  if (phone) await keyboard(page, 360, 28);
  const words = 'Diario de viaje ' + (phone ? 'Una tarde en el museo. '.repeat(60) : 'Segunda hoja.');
  await page.keyboard.insertText(words);
  await page.waitForFunction(() => {
    const area = document.querySelector('[data-writing-page] [data-writing-scroll]');
    const range = window.getSelection()?.getRangeAt(0);
    if (!area || !range) return false;
    const rect = area.getBoundingClientRect();
    const caret = range.getBoundingClientRect();
    return rect.height > 100 && caret.bottom <= rect.bottom + 1 && caret.top >= rect.top - 1;
  }, null, { timeout: 4000 });
  check(await active.getAttribute('data-agenda-day') === key, 'el diario mantiene la fecha seleccionada');
  const tools = await active.getByRole('toolbar').boundingBox();
  check(tools && tools.y + tools.height <= (phone ? 388 : 800), 'herramientas por encima del teclado');
  if (phone) {
    for (const [width, height, visible] of [[320, 568, 260], [844, 390, 188], [768, 1024, 560]]) {
      await page.setViewportSize({ width, height });
      await keyboard(page, visible);
      await page.waitForFunction(() => {
        const area = document.querySelector('[data-writing-page] [data-writing-scroll]');
        if (!area || !area.contains(document.activeElement)) return false;
        const rect = area.getBoundingClientRect();
        const caret = window.getSelection()?.getRangeAt(0).getBoundingClientRect();
        return rect.height > 55 && rect.right <= innerWidth && caret.bottom <= rect.bottom + 1 &&
          caret.top >= rect.top - 1 && rect.bottom < visualViewport.height;
      }, null, { timeout: 3500 });
      check(true, 'cursor visible en ' + width + '×' + height);
    }
    await active.getByRole('button', { name: 'Guardar y volver a la agenda' }).tap({ timeout: 3500 });
    await keyboard(page, null);
  } else await page.keyboard.press('Escape');
  await page.waitForSelector('html:not([data-agenda-writing])', { timeout: 3000 });
  check(await pages.count() === count && (await day.innerText()).includes('Diario de viaje'), 'vuelve a la agenda con el texto escrito');
}
