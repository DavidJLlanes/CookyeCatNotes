/**
 * The card ↔ editor transition.
 *
 * Everything here runs through the Web Animations API on `transform` and
 * `opacity` only, so the browser plays it on the compositor thread. Opening a
 * note mounts a rich-text editor and closing it saves to storage; neither can
 * stall a frame of the animation, because the main thread is not driving it.
 */

// Gentle acceleration, long landing. Exit keeps a little more initial momentum.
export const OPEN = { duration: 390, easing: 'cubic-bezier(0.22, 0.78, 0.22, 1)' } as const;
export const CLOSE = { duration: 310, easing: 'cubic-bezier(0.32, 0.07, 0.17, 1)' } as const;

/** Pose of the panel: its top-left corner is the transform origin. */
export interface Pose {
  x: number;
  y: number;
  sx: number;
  sy: number;
}

export const REST: Pose = { x: 0, y: 0, sx: 1, sy: 1 };

export const poseCss = (p: Pose): string => `translate(${p.x}px, ${p.y}px) scale(${p.sx}, ${p.sy})`;

/** Where the panel is right now, even halfway through an animation. */
export function currentPose(el: Element): Pose {
  // Without DOMMatrix (very old browsers, test DOMs) the panel is assumed at rest.
  if (typeof DOMMatrix === 'undefined') return REST;
  try {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return { x: m.e, y: m.f, sx: m.a || 1, sy: m.d || 1 };
  } catch {
    return REST;
  }
}

export function currentOpacity(el: Element): number {
  const v = parseFloat(getComputedStyle(el).opacity);
  return Number.isFinite(v) ? v : 1;
}

/** Pose that scales the panel by `scale` around the point it is centred on right now. */
export function centred(
  box: { left: number; top: number; width: number; height: number },
  from: Pose,
  scale: number,
): Pose {
  const cx = box.left + from.x + (box.width * from.sx) / 2;
  const cy = box.top + from.y + (box.height * from.sy) / 2;
  return {
    x: cx - box.left - (box.width * scale) / 2,
    y: cy - box.top - (box.height * scale) / 2,
    sx: scale,
    sy: scale,
  };
}

interface Timing {
  duration: number;
  easing?: string;
  delay?: number;
  /** `both` while opening (the first frame is already in place), `forwards` while closing. */
  fill?: FillMode;
}

/** Plays keyframes and returns the animation, or null where the browser cannot (then the end state simply applies). */
export function play(el: Element | null, frames: Keyframe[], timing: Timing): Animation | null {
  if (!el || typeof (el as HTMLElement).animate !== 'function') return null;
  return (el as HTMLElement).animate(frames, {
    duration: timing.duration,
    easing: timing.easing ?? 'linear',
    delay: timing.delay ?? 0,
    fill: timing.fill ?? 'both',
  });
}

/** Lets an opening animation go once it has landed: the inline style already holds the end state. */
export function releaseWhenDone(animation: Animation | null): void {
  animation?.finished.then(
    () => animation.cancel(),
    () => {},
  );
}

export const settled = (animations: (Animation | null)[]): Promise<unknown> =>
  Promise.all(animations.map((a) => a?.finished.catch(() => undefined)));

type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
type Anchor = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;

/** Match both card edges. An add button is a point of departure, not a card. */
function anchorPose(box: Box, anchor: Anchor | null, from: Pose, creating: boolean): Pose {
  if (!anchor || !anchor.width || !anchor.height || !box.width || !box.height) {
    const near = centred(box, from, .965);
    return { ...near, y: near.y + 18 };
  }
  const sx = creating ? .84 : anchor.width / box.width;
  const sy = creating ? .84 : anchor.height / box.height;
  return {
    x: anchor.x + (anchor.width - box.width * sx) / 2 - box.left,
    y: anchor.y + (anchor.height - box.height * sy) / 2 - box.top,
    sx, sy,
  };
}

/** The shell changes aspect ratio, but the lettering keeps a uniform scale.
 * Sample only on setup. The browser interpolates both tracks on the same clock. */
function contentFrames(from: Pose, to: Pose, opening: boolean, alpha: number): Keyframe[] {
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const sx = from.sx + (to.sx - from.sx) * t;
    const sy = from.sy + (to.sy - from.sy) * t;
    const scale = Math.min(sx, sy);
    const reveal = opening ? (t - .32) / .62 : 1 - t / .52;
    const u = Math.min(1, Math.max(0, reveal));
    return {
      transform: `scale(${scale / sx}, ${scale / sy})`,
      opacity: alpha * u * u * (3 - 2 * u),
    };
  });
}

export interface Surfaces {
  panel: HTMLElement;
  inner: HTMLElement | null;
  veil: HTMLElement | null;
  card: Element | null;
}

export function openNote({ panel, inner, veil, card }: Surfaces, origin: Anchor | null, creating: boolean, reduced: boolean) {
  const box = panel.getBoundingClientRect();
  const start = anchorPose(box, origin, REST, creating);
  const duration = reduced ? 120 : OPEN.duration;
  const animations = [
    play(veil, [{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'ease-out' }),
    play(panel, [{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 120 : origin && !creating ? 86 : 155, easing: 'ease-out' }),
  ];
  if (!reduced) {
    animations.push(
      play(panel, [{ transform: poseCss(start) }, { transform: poseCss(REST) }], OPEN),
      play(inner, contentFrames(start, REST, true, 1), OPEN),
    );
  }
  if (origin && !creating) animations.push(play(card, [{ opacity: 1 }, { opacity: 0 }], { duration: 105 }));
  return animations;
}

export function closeNote({ panel, inner, veil, card }: Surfaces, target: Anchor | null, reduced: boolean, running: (Animation | null)[]) {
  // Read before cancelling anything. A rect from after cancellation paired with
  // a transform from before cancellation would count an interrupted move twice.
  const pose = currentPose(panel);
  const r = panel.getBoundingClientRect();
  const box = {
    left: r.left - pose.x, top: r.top - pose.y,
    width: r.width / pose.sx, height: r.height / pose.sy,
  };
  const end = anchorPose(box, target, pose, false);
  const alpha = currentOpacity(panel);
  const body = inner ? currentOpacity(inner) : 1;
  const wash = veil ? currentOpacity(veil) : 1;
  const face = card ? currentOpacity(card) : 0;
  running.forEach((a) => a?.cancel());
  const duration = reduced ? 120 : target ? CLOSE.duration : 220;
  const timing = { ...CLOSE, duration, fill: 'both' } as const;
  const delay = reduced || !target ? 0 : duration * .54;
  const animations = [
    play(veil, [{ opacity: wash }, { opacity: 0 }], timing),
    play(panel, [{ opacity: alpha }, { opacity: 0 }], { delay, duration: duration - delay, easing: 'ease-in-out' }),
    play(card, [{ opacity: face }, { opacity: 1 }], { delay, duration: duration - delay, easing: 'ease-out' }),
  ];
  if (!reduced) {
    animations.push(
      play(panel, [{ transform: poseCss(pose) }, { transform: poseCss(end) }], timing),
      play(inner, contentFrames(pose, end, false, body), timing),
    );
  }
  return animations;
}
