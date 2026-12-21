// Animate the artwork inside the button so Motion retains control of the hit area.
const gestures: Record<string, string[]> = {
  settings: ['rotate(0deg)', 'rotate(105deg)', 'rotate(90deg)'],
  bell: ['none', 'rotate(23deg)', 'rotate(-18deg)', 'rotate(11deg)', 'rotate(-5deg)', 'none'],
  edit: ['none', 'translate(-8%, 5%) rotate(-12deg)', 'translate(3%, -6%)', 'translate(8%, 4%) rotate(5deg)', 'none'],
  pin: ['none', 'translate(10%, -15%) rotate(12deg)', 'translate(-5%, 6%) scale(.87)', 'none'],
  heart: ['none', 'scale(1.23)', 'scale(.96)', 'scale(1.12)', 'none'],
  trash: ['none', 'rotate(-10deg) translateY(-5%)', 'rotate(6deg)', 'none'],
  calendar: ['none', 'translateY(-8%) rotate(-5deg)', 'none'],
  basket: ['none', 'rotate(8deg)', 'rotate(-5deg)', 'none'],
  check: ['none', 'scale(.76)', 'scale(1.12)', 'none'],
};
const aliases: Record<string, string> = { bellPlus: 'bell', pinFilled: 'pin', heartFilled: 'heart', note: 'edit' };

export function animateIcons(): () => void {
  const running = new WeakMap<Element, Animation>();
  const trigger = (event: PointerEvent | MouseEvent): void => {
    if (event.button !== 0 || (event.type === 'click' && event.detail !== 0)) return;
    if (!(event.target instanceof Element) || document.documentElement.dataset.motion === 'reduced' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const button = event.target.closest('button:not(:disabled)');
    const icon = button?.querySelector<SVGSVGElement | HTMLElement>('[data-glyph]');
    if (!icon || !icon.animate) return;
    const name = icon.dataset.glyph ?? '';
    const kind = aliases[name] ?? name;
    const frames = gestures[kind];
    if (!frames) return;
    const lid = icon.querySelector<SVGPathElement>('[data-lid]');
    const target = lid ?? icon;
    const moves = lid ? ['none', 'rotate(-26deg)', 'rotate(-19deg)', 'rotate(2deg)', 'none'] : frames;
    const origin = lid ? '4px 6.5px' : kind === 'bell' ? '50% 20%' : '50% 50%';
    running.get(target)?.cancel();
    running.set(target, target.animate(moves.map((transform) => ({ transform, transformOrigin: origin })), {
      duration: kind === 'bell' ? 510 : kind === 'pin' ? 270 : 390,
      easing: 'ease-out',
    }));
  };
  document.addEventListener('pointerdown', trigger, true);
  document.addEventListener('click', trigger, true);
  return () => {
    document.removeEventListener('pointerdown', trigger, true);
    document.removeEventListener('click', trigger, true);
  };
}
