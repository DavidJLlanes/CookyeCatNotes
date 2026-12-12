/**
 * Performance budget with a big library.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   BASE=http://localhost:4173/notas/ NOTES=3000 THROTTLE=4 node e2e/perf/run.mjs
 *
 * EXTRA_CSS injects a stylesheet (to A/B a rule); ONLY=scroll,type limits the scenarios.
 * THROTTLE slows the CPU (4 ≈ a mid-range phone). CHROME=/path picks the browser.
 * Prints one JSON line per scenario; exits 1 when a budget is broken.
 */
import { createRequire } from 'node:module';
import { RECORDER } from './frames.mjs';
import { seedNotes } from './seed.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const BASE = process.env.BASE ?? 'http://localhost:4173/notas/';
const COUNT = Number(process.env.NOTES ?? 3000);
const THROTTLE = Number(process.env.THROTTLE ?? 4);
const MOBILE = process.env.MOBILE === '1';
const BUDGET = { over50ms: Number(process.env.MAX_STALLS ?? 3) };

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-gpu'],
});
const ctx = await browser.newContext(
  MOBILE
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 800 } },
);
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  localStorage.setItem('ccn.lock', JSON.stringify({ v: 1, disabled: true }));
  localStorage.setItem(
    'ccn.settings',
    JSON.stringify({ state: { onboarded: true, name: 'David', sounds: false, haptics: false }, version: 5 }),
  );
});
await page.goto(BASE);
await page.waitForTimeout(2500);
await seedNotes(page, COUNT);
const t0 = Date.now();
await page.reload();
await page.waitForSelector('[data-note-card]', { timeout: 60000 });
const boot = Date.now() - t0;
await page.waitForTimeout(2500);
if (THROTTLE > 1) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
}
if (process.env.EXTRA_CSS) await page.addStyleTag({ content: process.env.EXTRA_CSS });
await page.evaluate(RECORDER);

const results = { build: BASE, notes: COUNT, throttle: THROTTLE, mobile: MOBILE, bootMs: boot };
const only = process.env.ONLY?.split(',');
const cdp = await ctx.newCDPSession(page);
/** PROFILE=type prints where the main thread spent that scenario (top self-time functions). */
async function profile(run) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  await run();
  const { profile: p } = await cdp.send('Profiler.stop');
  const self = new Map();
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  p.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame;
    const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + (p.timeDeltas[i] ?? 0));
  });
  // PROFILE_INCLUSIVE=1: time including callees, which names the caller that is slow.
  if (process.env.PROFILE_INCLUSIVE) {
    const parent = new Map();
    p.nodes.forEach((n) => n.children?.forEach((c) => parent.set(c, n.id)));
    self.clear();
    p.samples.forEach((id, i) => {
      const seen = new Set();
      for (let at = id; at !== undefined; at = parent.get(at)) {
        const f = byId.get(at).callFrame;
        if (!f.url) continue;
        const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`;
        if (seen.has(key)) continue;
        seen.add(key);
        self.set(key, (self.get(key) ?? 0) + (p.timeDeltas[i] ?? 0));
      }
    });
  }
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.PROFILE_TOP ?? 14));
  console.error(top.map(([k, v]) => `${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`).join('\n'));
}
const measure = async (name, action) => {
  if (only && !only.includes(name)) return;
  await page.evaluate(() => window.__perf.begin());
  if (process.env.PROFILE === name) {
    console.error('--- profile: ' + name);
    await profile(action);
  } else await action();
  results[name] = await page.evaluate(() => window.__perf.end());
};

// 1. Scrolling through the library.
await measure('scroll', async () => {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        let n = 0;
        const step = () => {
          window.scrollBy(0, 46);
          if (++n < 220) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      }),
  );
});
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(800);

// 2. Searching.
const search = page.locator('input[type=search], input[placeholder*="Buscar"]').first();
if (await search.count()) {
  await measure('search', async () => {
    await search.click();
    await page.keyboard.type('proyecto', { delay: 90 });
    await page.waitForTimeout(600);
  });
  await page.keyboard.press('Escape');
  await search.fill('');
  await page.waitForTimeout(800);
}

// 3. Open a note, type, close it (the saves happen while the animation runs).
const card = page.locator('[data-note-id] article').nth(6);
await measure('open', async () => {
  await card.click();
  await page.waitForTimeout(700);
});
await measure('type', async () => {
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('Escribiendo con muchas notas guardadas', { delay: 35 });
  await page.waitForTimeout(500);
});
await measure('close', async () => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
});

const mounted = await page.locator('[data-note-card]').count();

// 4. Agenda with the same library: open it, turn months, open a day and write on its sheet.
if (MOBILE) {
  await page.getByRole('button', { name: 'Menú' }).first().click();
  await page.waitForTimeout(700);
}
await measure('agendaOpen', async () => {
  await page.getByRole('button', { name: 'Agenda' }).first().click();
  await page.waitForTimeout(900);
});
await measure('agendaTurn', async () => {
  for (let i = 0; i < 6; i++) {
    await page.getByRole('button', { name: 'Anterior' }).first().click();
    await page.waitForTimeout(260);
  }
  await page.waitForTimeout(500);
});
await measure('agendaDay', async () => {
  await page.locator('[role=gridcell]').nth(15).click();
  await page.waitForTimeout(900);
});
await measure('agendaType', async () => {
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('Planes para este día con muchas notas', { delay: 35 });
  await page.waitForTimeout(500);
});
results.mountedCards = mounted;
results.errors = errors;
console.log(JSON.stringify(results));
await browser.close();
const stalls = ['scroll', 'search', 'open', 'type', 'close', 'agendaOpen', 'agendaTurn', 'agendaDay', 'agendaType'].reduce((n, k) => n + (results[k]?.over50ms ?? 0), 0);
if (errors.length || stalls > BUDGET.over50ms * 9) process.exit(1);
