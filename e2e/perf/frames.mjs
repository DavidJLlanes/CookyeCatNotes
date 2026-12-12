/**
 * In-page frame and long-task recorder. `begin(label)` / `end()` bracket one
 * interaction; `end()` returns how many frames missed 60 fps and how long the
 * main thread was blocked, which is what makes an animation drop frames.
 */
export const RECORDER = () => {
  const w = window;
  if (w.__perf) return;
  const perf = (w.__perf = { frames: [], tasks: [], active: false, raf: 0, last: 0 });
  new PerformanceObserver((list) => {
    if (perf.active) for (const e of list.getEntries()) perf.tasks.push(e.duration);
  }).observe({ entryTypes: ['longtask'] });
  const tick = (t) => {
    if (perf.active && perf.last) perf.frames.push(t - perf.last);
    perf.last = t;
    perf.raf = requestAnimationFrame(tick);
  };
  perf.raf = requestAnimationFrame(tick);
  perf.begin = () => {
    perf.frames = [];
    perf.tasks = [];
    perf.last = 0;
    perf.active = true;
  };
  perf.end = () => {
    perf.active = false;
    const f = perf.frames.slice().sort((a, b) => a - b);
    const pct = (p) => f[Math.min(f.length - 1, Math.floor(f.length * p))] ?? 0;
    return {
      frames: f.length,
      p50: +pct(0.5).toFixed(1),
      p95: +pct(0.95).toFixed(1),
      worst: +(f[f.length - 1] ?? 0).toFixed(1),
      over20ms: f.filter((x) => x > 20).length,
      over50ms: f.filter((x) => x > 50).length,
      longTasks: perf.tasks.length,
      blockedMs: Math.round(perf.tasks.reduce((a, b) => a + Math.max(0, b - 50), 0)),
    };
  };
};
