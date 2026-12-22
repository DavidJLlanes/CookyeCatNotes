/** Tiny brass glints and a ring of ink, local to the checked item. */
export function completeAt(el: Element): void {
  const box = el.getBoundingClientRect();
  burst(box.left + box.width / 2, box.top + box.height / 2);
}

export function burst(x: number, y: number, count = 8): void {
  if (document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:0;height:0;pointer-events:none;z-index:120`;
  const halo = document.createElement('span');
  halo.style.cssText = 'position:absolute;inset:-12px;border:1.6px solid #bc8945;border-radius:50%';
  layer.append(halo);
  document.body.append(layer);
  const ring = halo.animate([
    { transform: 'scale(.68)', opacity: .9 },
    { transform: 'scale(1.95)', opacity: 0 },
  ], { duration: 490, easing: 'ease-out', fill: 'forwards' });
  ring.onfinish = ring.oncancel = () => layer.remove();
  for (let i = 0; i < count; i++) {
    const part = document.createElement('span');
    const angle = (i + .35) * Math.PI * 2 / count;
    const distance = i % 2 ? 24 : 32;
    part.style.cssText = 'position:absolute;inset:-3px;background:' + (i % 2 ? '#976236' : '#dbab5e') +
      ';clip-path:polygon(50% 0,65% 35%,100% 50%,65% 65%,50% 100%,35% 65%,0 50%,35% 35%)';
    layer.append(part);
    const move = (r: number) => `translate(${r * Math.cos(angle)}px,${r * Math.sin(angle)}px)`;
    part.animate([
      { transform: move(7) + ' scale(.3)', opacity: 0 },
      { transform: move(distance * .72) + ' scale(1.3)', opacity: 1, offset: .36 },
      { transform: move(distance) + ' scale(.45)', opacity: 0 },
    ], { duration: 460, easing: 'ease-out', fill: 'forwards' });
  }
}
