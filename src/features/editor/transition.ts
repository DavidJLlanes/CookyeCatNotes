/**
 * The card ↔ editor transition.
 *
 * Everything here runs through the Web Animations API on `transform` and
 * `opacity` only, so the browser plays it on the compositor thread. Opening a
 * note mounts a rich-text editor and closing it saves to storage; neither can
 * stall a frame of the animation, because the main thread is not driving it.
 */

/** Same curves the app has always used for this move (iOS-like). */
export const OPEN = { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' } as const;
export const CLOSE = { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' } as const;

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
