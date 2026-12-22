export async function testEventBands(page, check) {
  const panel = page.getByRole('dialog', { name: 'Eventos', exact: true });
  const button = name => panel.getByRole('button', { name, exact: true });
  const open = async () => {
    await page.getByRole('button', { name: 'Eventos', exact: true }).click({ timeout: 5000 });
    await panel.waitFor({ timeout: 4000 });
  };
  for (const [name, color, start, end] of [
    ['Vacaciones', 'Ocre', '2027-06-21', '2027-07-11'],
    ['Festival', 'Burdeos', '2027-06-30', '2027-06-30'],
  ]) {
    await open();
    await panel.getByPlaceholder('Vacaciones, festival…').fill(name);
    await button(color).click();
    await panel.getByLabel('Desde', { exact: true }).fill(start);
    await panel.getByLabel('Hasta', { exact: true }).fill(end);
    await button('Guardar evento').click({ timeout: 4000 });
    await panel.waitFor({ state: 'hidden', timeout: 5000 });
  }
  await open();
  await panel.getByLabel('Desde', { exact: true }).fill('2027-06-30');
  const bands = date => panel.locator('button[aria-describedby$="' + date + '"] > span[title] > span');
  const dyes = await bands('2027-06-30').evaluateAll(nodes => nodes.map(node =>
    node.offsetHeight && getComputedStyle(node).backgroundColor));
  check(dyes.includes('rgb(181, 122, 35)') && dyes.includes('rgb(145, 61, 80)'),
    'dos eventos conservan sus colores sobre la fecha seleccionada');
  await button('Mes siguiente').click();
  check(await bands('2027-07-01').count() === 1 && await bands('2027-07-11').count() === 1 &&
    await bands('2027-07-12').count() === 0, 'las bandas de Eventos continúan hasta el último día en otro mes');
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden', timeout: 4000 });
}
