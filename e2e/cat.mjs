/** The cat's head in the top bar: plays the meowing cat over the app, and goes away with the pet. */
export async function testCatShow(page, check, base) {
  const button = page.getByRole('button', { name: 'Ver maullar a KookyeCat', exact: true });
  const show = page.locator('[data-cat-show]');
  const box = await button.boundingBox();
  check(box.y + box.height < page.viewportSize().height / 4, 'la cabeza del gato está en el cuarto superior');
  await button.click();
  await page.waitForFunction(() => document.querySelector('[data-cat-show] video')?.currentTime > 1.2, null, { timeout: 10000 });
  check(true, 'el gato se reproduce al tocar su cabeza');
  check(await show.evaluate((el) => getComputedStyle(el).pointerEvents === 'none'), 'la app se puede usar con el gato delante');
  await button.click();
  await show.waitFor({ state: 'detached', timeout: 3000 });
  check(true, 'otro toque lo retira');
  const quiet = (on) => page.evaluate((v) => {
    const pet = JSON.parse(localStorage.getItem('ccn.pet') ?? '{"state":{},"version":0}');
    pet.state.quiet = v;
    localStorage.setItem('ccn.pet', JSON.stringify(pet));
  }, on);
  await quiet(true);
  await page.goto(base);
  await page.locator('header input[type="search"]').first().waitFor({ timeout: 8000 });
  check((await button.count()) === 0, 'sin mascota no hay cabeza de gato');
  await quiet(false);
  await page.goto(base);
  await button.waitFor({ timeout: 8000 });
}
