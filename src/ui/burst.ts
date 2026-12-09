/**
 * Confetti-like particle burst at a screen point. Plain DOM + Web Animations
 * (compositor-only transforms/opacity), removed automatically when done.
 */
const COLORS = ['#ffb35c', '#f0782f', '#ffd27d', '#8d64f5', '#2fc7a6', '#f4646f'];

export function burst(x: number, y: number, count = 14): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:120`;
  document.body.appendChild(layer);
  const animations: Animation[] = [];
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    const size = 4 + Math.random() * 5;
    const round = Math.random() > 0.4;
    p.style.cssText = `position:absolute;left:${-size / 2}px;top:${-size / 2}px;width:${size}px;height:${round ? size : size * 0.45}px;border-radius:${round ? '50%' : '2px'};background:${COLORS[i % COLORS.length]}`;
    layer.appendChild(p);
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 22 + Math.random() * 30;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    animations.push(
      p.animate(
        [
          { transform: 'translate(0,0) scale(0.4) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(1) rotate(${Math.random() * 180}deg)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${dx * 1.15}px, ${dy * 1.15 + 18}px) scale(0.6) rotate(${Math.random() * 360}deg)`, opacity: 0 },
        ],
        { duration: 620 + Math.random() * 200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
      ),
    );
  }
  void Promise.all(animations.map((a) => a.finished)).finally(() => layer.remove());
}
