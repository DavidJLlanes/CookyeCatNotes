import { createPortal } from 'react-dom';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import styles from './PageCurl.module.css';

/**
 * Pages that turn like paper. The sheet being turned folds along a line that
 * follows the corner (or the finger): what is left of it stays put, the part
 * past the fold flips over showing its back, and the page underneath appears
 * in the shadow it casts. A single page hinges on the rings at its left; on a
 * spread the right page swings over onto the left one, its back being the next
 * left page.
 *
 * Every frame only writes transforms and opacities (nothing is measured or
 * repainted while a page turns): the fold is a large rotated box that clips the
 * sheet, the sheet counter-rotated inside it so it stays still, and the back is
 * the same sheet mirrored across the fold.
 */

export interface PageRender {
  /** The page people can use; the others are only seen while turning. */
  live: boolean;
  /** Only the first page of a spread (the back of the sheet being turned). */
  first?: boolean;
}

interface PageCurlProps {
  /** Key of what is shown: a day or a month, `YYYY-MM-DD`, so later pages sort after earlier ones. */
  pageKey: string;
  spread: boolean;
  /** No folding: pages change at once. */
  reduced: boolean;
  /** Whether a finger may turn the page from anywhere on it (otherwise only from its edges). */
  swipeAnywhere?: boolean;
  /** The key a turn in that direction lands on. */
  neighbor(key: string, dir: 1 | -1): string;
  /** A turn made by hand went through: move the agenda there. */
  onTurn(dir: 1 | -1): void;
  render(key: string, how: PageRender): ReactNode;
}

type Vec = { x: number; y: number };

interface Turn {
  id: number;
  dir: 1 | -1;
  /** The other page: where a hand turn would land, or where an automatic one came from. */
  other: string;
  /** The agenda already shows the destination. */
  committed: boolean;
}

/** Sizes of the turn, measured once when it starts. */
interface Rig {
  W: number;
  H: number;
  /** The hinge (rings), as x. */
  h: number;
  /** Corner being turned (y = top or bottom). */
  C: Vec;
  /** Where that corner ends once the page has turned. */
  E: Vec;
  /** Scale of the clipping box, big enough to cover the sheet whatever the fold. */
  k: number;
  /** Length of the strips laid along the fold. */
  L: number;
  /** Left of the box holding the back of the sheet. */
  x0: number;
}

interface Anim {
  /** The corner along the path, for an eased progress. */
  at(e: number): Vec;
  ease(t: number): number;
  dur: number;
  start: number;
  running: Animation[];
  done(): void;
}

/** Transforms of every piece of a sheet folded with its corner at one place. */
interface Pose {
  th: number;
  clip: string;
  inner: string;
  flap: string;
  shade: string;
  cast: string;
  shadow: number;
  light: number;
}

interface Drag {
  id: number;
  type: string;
  start: Vec;
  /** Corner position when the drag began. */
  from: Vec;
  dir: 1 | -1 | 0;
  /** Only the edges grab (mouse, or a page that is written in). */
  edge: boolean;
  active: boolean;
  /** Recent positions, for the speed of the release. */
  trail: { x: number; t: number }[];
  gain: number;
}

const GAP = 48;
const EDGE = 44;
const PEEK = { x: -64, y: -48 };

/**
 * React hands the events of a sheet opened from a page (pen, calendar wheels…) to the page
 * too, although it is drawn elsewhere: those must never take hold of the paper.
 */
const onPaper = (e: { target: EventTarget; currentTarget: Element }) => e.currentTarget.contains(e.target as Node);

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

let seq = 0;

export function PageCurl({ pageKey, spread, reduced, swipeAnywhere, neighbor, onTurn, render }: PageCurlProps) {
  const [view, setView] = useState<{ key: string; turn: Turn | null }>({ key: pageKey, turn: null });
  let turn = view.turn;
  if (view.key !== pageKey) {
    // The agenda moved: either the page in hand was let go past the middle, or something
    // else (a button, «Hoy», a day sent here) changed it and the sheet turns by itself.
    turn =
      turn && !turn.committed && turn.other === pageKey
        ? { ...turn, other: view.key, committed: true }
        : reduced
          ? null
          : { id: ++seq, dir: pageKey > view.key ? 1 : -1, other: view.key, committed: true };
    setView({ key: pageKey, turn });
  }

  const deck = useRef<HTMLDivElement>(null);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const attachDeck = useCallback((node: HTMLDivElement | null) => {
    deck.current = node;
    setLayer(spread && node ? node.closest('[data-book-spread]')?.querySelector<HTMLElement>('[data-turn-layer]') ?? null : null);
  }, [spread]);
  const lifted = useRef<HTMLDivElement>(null);
  const penumbra = useRef<HTMLSpanElement>(null);
  const cast = useRef<HTMLSpanElement>(null);
  const g = useRef({
    bound: 0,
    rig: null as Rig | null,
    P: { x: 0, y: 0 } as Vec,
    anim: null as Anim | null,
    drag: null as Drag | null,
    peek: false,
    /** How the next turn starts: corner height and position. */
    plan: null as { cy: number; P?: Vec } | null,
    swallowClick: false,
    els: null as null | { folds: { clip: HTMLElement; inner: HTMLElement }[]; flap: HTMLElement | null; shade: HTMLElement | null },
  });

  const earlier = turn ? (turn.dir > 0 === turn.committed ? turn.other : pageKey) : pageKey;
  const later = turn ? (earlier === pageKey ? turn.other : pageKey) : pageKey;

  /** Draws the sheet with its corner at P (while a finger holds it). */
  const apply = useCallback((P: Vec) => {
    const s = g.current;
    const r = s.rig;
    const els = s.els;
    if (!r || !els) return;
    const p = clampCorner(P, r);
    s.P = p;
    const q = pose(p, r, null);
    if (!q) {
      for (const { clip, inner } of els.folds) {
        clip.style.transform = '';
        inner.style.transform = '';
      }
      if (els.flap) els.flap.style.visibility = 'hidden';
      if (penumbra.current) penumbra.current.style.opacity = '0';
      if (cast.current) cast.current.style.opacity = '0';
      return;
    }
    for (const { clip, inner } of els.folds) {
      clip.style.transform = q.clip;
      inner.style.transform = q.inner;
    }
    if (els.flap) {
      els.flap.style.visibility = 'visible';
      els.flap.style.transform = q.flap;
    }
    if (els.shade) {
      els.shade.style.transform = q.shade;
      els.shade.style.opacity = String(q.light);
    }
    if (penumbra.current) {
      penumbra.current.style.transform = q.flap;
      penumbra.current.style.opacity = String(q.shadow);
    }
    if (cast.current) {
      cast.current.style.transform = q.cast;
      cast.current.style.opacity = String(q.shadow);
    }
  }, []);

  const stop = useCallback(() => {
    const s = g.current;
    const a = s.anim;
    if (!a) return;
    s.anim = null;
    apply(a.at(a.ease(Math.min(1, Math.max(0, (performance.now() - a.start) / a.dur)))));
    a.running.forEach((x) => x.cancel());
  }, [apply]);

  /**
   * Moves the corner to `to` along a slight arc. The whole path is handed to the
   * compositor as keyframes, so the page keeps turning smoothly even while the
   * next one is being drawn. Each keyframe is an exact pose, and every value
   * between two of them is too: the clip and the sheet inside it share their
   * angle and fold point, so the sheet never drifts.
   */
  const animate = useCallback(
    (to: Vec, opts: { dur: number; lift?: number; ease?: (t: number) => number; done(): void }) => {
      const s = g.current;
      stop();
      const r = s.rig;
      const els = s.els;
      if (!r || !els) return opts.done();
      const from = { ...s.P };
      const lift = opts.lift ?? 0;
      const ease = opts.ease ?? easeOut;
      const at = (e: number): Vec =>
        clampCorner({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e - lift * Math.sin(Math.PI * e) }, r);
      const n = Math.max(8, Math.round(opts.dur / 20));
      const poses: (Pose | null)[] = [];
      let th: number | null = null;
      for (let i = 0; i <= n; i++) {
        const q = pose(at(ease(i / n)), r, th);
        if (q) th = q.th;
        poses.push(q);
      }
      // Flat ends (the sheet lying down) borrow the angle of their neighbour, folded at the corner.
      const firstBent = poses.find((q) => q);
      if (!firstBent) {
        apply(to);
        return opts.done();
      }
      for (let i = 0; i <= n; i++) {
        if (poses[i]) continue;
        const near = poses.slice(0, i).reverse().find((q) => q) ?? firstBent;
        poses[i] = pose(r.C, r, near.th, true);
      }
      const list = poses as Pose[];
      const timing: KeyframeAnimationOptions = { duration: opts.dur, easing: 'linear', fill: 'forwards' };
      const clips = list.map(q => ({ transform: q.clip }));
      const counters = list.map(q => ({ transform: q.inner }));
      const running = els.folds.flatMap(({ clip, inner }) => [
        clip.animate(clips, timing), inner.animate(counters, timing),
      ]);
      if (els.flap) {
        els.flap.style.visibility = 'visible';
        running.push(els.flap.animate(list.map((q) => ({ transform: q.flap })), timing));
      }
      if (els.shade) running.push(els.shade.animate(list.map((q) => ({ transform: q.shade, opacity: q.light })), timing));
      if (penumbra.current) running.push(penumbra.current.animate(list.map((q) => ({ transform: q.flap, opacity: q.shadow })), timing));
      if (cast.current) running.push(cast.current.animate(list.map((q) => ({ transform: q.cast, opacity: q.shadow })), timing));
      const a: Anim = { at, ease, dur: opts.dur, start: performance.now(), running, done: opts.done };
      s.anim = a;
      running[0]!.onfinish = () => {
        if (s.anim !== a) return;
        s.anim = null;
        apply(to);
        running.forEach((x) => x.cancel());
        a.done();
      };
    },
    [apply, stop],
  );

  /** The turn is over: only the page shown stays. */
  const settle = useCallback(() => {
    const s = g.current;
    stop();
    s.peek = false;
    s.rig = null;
    s.els = null;
    if (cast.current) cast.current.style.opacity = '0';
    setView((v) => (v.turn ? { ...v, turn: null } : v));
  }, [stop]);

  // A new turn: measure once, draw its first frame before it is painted, and run it if it turns by itself.
  useLayoutEffect(() => {
    const s = g.current;
    const box = deck.current;
    if (!turn || !box) {
      s.bound = 0;
      return;
    }
    const top = box.querySelector<HTMLElement>(':scope > [data-role="top"]');
    const clip = top?.firstElementChild as HTMLElement | null;
    const inner = clip?.firstElementChild as HTMLElement | null;
    if (!clip || !inner) return;
    // Both layers use exactly the same fold and counter-transform.
    const folds = [{ clip, inner }];
    const upper = lifted.current;
    if (upper && upper.firstElementChild instanceof HTMLElement) {
      folds.push({ clip: upper, inner: upper.firstElementChild });
    }
    const surface = upper ?? inner;
    s.els = {
      folds,
      flap: surface.querySelector<HTMLElement>('[data-flap]'),
      shade: surface.querySelector<HTMLElement>('[data-flap-shade]'),
    };
    if (s.bound === turn.id) return;
    s.bound = turn.id;
    // Whatever was moving before lets go: only the sheet in hand is folded.
    s.anim?.running.forEach((x) => x.cancel());
    s.anim = null;
    box.querySelectorAll<HTMLElement>(':scope > [data-role] > *, :scope > [data-role] > * > *').forEach((el) => {
      if (el === clip || el === inner) return;
      el.getAnimations().forEach((x) => x.cancel());
      el.style.transform = '';
    });
    const W = box.clientWidth;
    const H = box.clientHeight;
    const h = spread ? W / 2 : 0;
    const plan = s.plan;
    s.plan = null;
    const cy = plan?.cy ?? H;
    const diag = Math.hypot(W, H);
    s.rig = {
      W,
      H,
      h,
      C: { x: W, y: cy },
      E: { x: 2 * h - W, y: cy },
      k: Math.max((2 * diag) / H, diag / W) * 1.1,
      L: 2 * diag,
      x0: spread ? (W + GAP) / 2 : 0,
    };
    const r = s.rig;
    if (s.els.shade) s.els.shade.style.height = `${r.L}px`;
    if (cast.current) cast.current.style.height = `${r.L}px`;
    // Turning back by itself, the earlier page starts turned away; otherwise it starts lying over the later one.
    apply(plan?.P ?? (turn.committed && turn.dir < 0 ? r.E : r.C));
    if (!turn.committed && !plan?.P) {
      // A peek: the corner lifts a little.
      animate({ x: r.C.x + PEEK.x, y: r.C.y + PEEK.y }, { dur: 320, done: () => {} });
    } else if (turn.committed) {
      s.drag = null;
      // Turned by a button: the corner lifts, curls over and lies down on the other side.
      const lift = (cy > H / 2 ? 1 : -1) * H * 0.2;
      animate(turn.dir > 0 ? r.E : r.C, { dur: spread ? 760 : 680, lift, ease: easeInOut, done: settle });
    }
  });

  useEffect(() => () => g.current.anim?.running.forEach((x) => x.cancel()), []);

  /** Starts a turn by hand (or a peek at the corner); the next render mounts the other page. */
  const begin = (dir: 1 | -1, cy: number, P?: Vec): void => {
    const s = g.current;
    stop();
    s.rig = null;
    s.plan = { cy, P };
    setView((v) => ({ ...v, turn: { id: ++seq, dir, other: neighbor(v.key, dir), committed: false } }));
  };

  const local = (e: { clientX: number; clientY: number }): Vec => {
    const b = deck.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  const zoneOf = (p: Vec, W: number): 1 | -1 | 0 => (p.x > W - EDGE ? 1 : p.x < EDGE + (spread ? 0 : 12) ? -1 : 0);

  const release = (d: Drag): void => {
    const s = g.current;
    const r = s.rig;
    if (!r || !turn) return settle();
    const last = d.trail[d.trail.length - 1];
    const first = last && (d.trail.find((p) => last.t - p.t < 90) ?? last);
    const v = last && first && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
    const span = Math.hypot(r.E.x - r.C.x, r.E.y - r.C.y);
    const prog = Math.hypot(s.P.x - r.C.x, s.P.y - r.C.y) / span;
    const along = turn.dir > 0 ? prog : 1 - prog;
    const fling = -turn.dir * v;
    const go = fling > 0.15 || (along > 0.25 && fling > -0.2);
    const to = turn.dir > 0 === go ? r.E : r.C;
    const left = Math.hypot(to.x - s.P.x, to.y - s.P.y);
    animate(to, { dur: Math.max(200, Math.min(520, (left / span) * 700)), done: settle });
    if (go) onTurn(turn.dir);
  };

  // While a page is held, the finger is followed wherever it goes (over the rings, off the page).
  const onDragMove = (e: PointerEvent): void => {
    const s = g.current;
    const d = s.drag;
    const box = deck.current;
    if (!d || !box) return;
    if (d.id !== e.pointerId) return;
    const p = local(e);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    d.trail.push({ x: p.x, t: e.timeStamp });
    if (d.trail.length > 12) d.trail.shift();
    if (!d.active) {
      if (Math.hypot(dx, dy) < (d.type === 'mouse' ? 4 : 10) || (!d.dir && Math.abs(dx) < 10)) {
        if (!d.dir && Math.abs(dy) > 12) s.drag = null;
        return;
      }
      if (!d.dir && Math.abs(dx) < Math.abs(dy) * 1.2) {
        s.drag = null;
        return;
      }
      const dir: 1 | -1 = d.dir || (dx < 0 ? 1 : -1);
      d.dir = dir;
      d.active = true;
      const H = box.clientHeight;
      const cy = s.peek && s.rig ? s.rig.C.y : d.start.y > H / 2 ? H : 0;
      // From the edge the corner stays under the finger; a swipe across the page turns it all.
      d.gain = d.edge ? (dir > 0 ? 1.2 : 2) : dir > 0 ? 1.6 : 2;
      if (s.peek && turn && dir > 0) {
        s.peek = false;
        stop();
        d.from = { ...s.P };
      } else {
        if (s.peek) {
          s.peek = false;
          stop();
        }
        const W = box.clientWidth;
        const h = spread ? W / 2 : 0;
        d.from = dir > 0 ? { x: W, y: cy } : { x: 2 * h - W, y: cy };
        begin(dir, cy, d.from);
      }
      return;
    }
    if (s.rig) apply({ x: d.from.x + dx * d.gain, y: d.from.y + dy * (d.edge ? 1 : 0.5) });
  };
  const onDragUp = (e: PointerEvent): void => {
    const s = g.current;
    const d = s.drag;
    if (!d || d.id !== e.pointerId) return;
    s.drag = null;
    if (!d.active) return;
    s.swallowClick = true;
    setTimeout(() => (s.swallowClick = false), 0);
    release(d);
  };
  const onDragCancel = (e: PointerEvent): void => {
    const s = g.current;
    const d = s.drag;
    if (!d || d.id !== e.pointerId) return;
    s.drag = null;
    if (d.active && s.rig && turn) animate(turn.dir > 0 ? s.rig.C : s.rig.E, { dur: 260, done: settle });
  };
  const handlers = useRef({ onDragMove, onDragUp, onDragCancel });
  handlers.current = { onDragMove, onDragUp, onDragCancel };
  /** Follows one pointer on the whole window until it lets go. */
  const follow = (): void => {
    const move = (e: PointerEvent) => handlers.current.onDragMove(e);
    const end = (e: PointerEvent) => {
      if (g.current.drag && g.current.drag.id !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (e.type === 'pointerup') handlers.current.onDragUp(e);
      else handlers.current.onDragCancel(e);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  if (reduced) {
    // No folding: a swipe still turns the page, which simply changes.
    return (
      <div
        className={styles.deck}
        data-spread={spread || undefined}
        onPointerDown={(e) => {
          if (!onPaper(e)) return;
          if ((e.target as Element).closest('input, textarea, select, [data-agenda-day] button, [contenteditable="true"]') || document.documentElement.dataset.agendaWriting) return;
          g.current.drag =
            e.pointerType === 'touch' && swipeAnywhere
              ? { id: e.pointerId, type: 'touch', start: { x: e.clientX, y: e.clientY }, from: { x: 0, y: 0 }, dir: 0, edge: false, active: false, trail: [], gain: 1 }
              : null;
        }}
        onPointerUp={(e) => {
          const d = g.current.drag;
          g.current.drag = null;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.start.x;
          const dy = e.clientY - d.start.y;
          if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.8) onTurn(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => (g.current.drag = null)}
      >
        <div key={pageKey} className={styles.sheet} data-role="solo">
          <div className={styles.clip}>
            <div className={styles.inner}>{render(pageKey, { live: true })}</div>
          </div>
        </div>
      </div>
    );
  }

  const flap = turn && (
    <div className={styles.flapBound} aria-hidden="true">
      <span ref={penumbra} className={styles.penumbra} />
      <div className={styles.flap} data-flap="">
        {spread ? (
          <div className={styles.mirror}>
            <span className={styles.paper} data-side="left" />
            <div className={styles.backPage}>{render(later, { live: false, first: true })}</div>
          </div>
        ) : (
          <span className={styles.paper} data-back="" />
        )}
        <span className={styles.flapShade} data-flap-shade="" />
      </div>
    </div>
  );
  const keys = turn ? [later, earlier] : [pageKey];
  return (
    <div
      ref={attachDeck}
      className={styles.deck}
      data-spread={spread || undefined}
      onClickCapture={(e) => {
        if (g.current.swallowClick) {
          g.current.swallowClick = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onPointerDown={(e) => {
        const s = g.current;
        if (!onPaper(e) || !e.isPrimary || e.button !== 0 || s.drag) return;
        const box = deck.current!;
        const p = local(e);
        const zone = s.peek ? 1 : zoneOf(p, box.clientWidth);
        const target = e.target as Element;
        if (target.closest('input, textarea, select, [data-agenda-day] button, [contenteditable="true"]') || document.documentElement.dataset.agendaWriting) return;
        const busy =
          !!target.closest('[draggable="true"]') ||
          !!(document.activeElement && box.contains(document.activeElement) && document.activeElement.closest('[contenteditable="true"]'));
        const anywhere = e.pointerType !== 'mouse' && swipeAnywhere && !busy;
        if (!zone && !anywhere) return;
        if (s.anim && !s.peek) {
          // Still turning: let it land first.
          return;
        }
        // Grabbing a page by its edge with a mouse must not select its words.
        if (e.pointerType === 'mouse') e.preventDefault();
        s.drag = {
          id: e.pointerId,
          type: e.pointerType,
          start: p,
          from: s.peek ? { ...s.P } : { x: 0, y: 0 },
          dir: zone,
          edge: !anywhere || zone !== 0,
          active: false,
          trail: [{ x: p.x, t: e.timeStamp }],
          gain: 1,
        };
        follow();
      }}
      onPointerMove={(e) => {
        const s = g.current;
        if (s.drag || !onPaper(e)) return;
        const box = deck.current!;
        const p = local(e);
        // A mouse near the outer corner lifts it a little, as an invitation.
        if (e.pointerType !== 'mouse' || e.buttons) return;
        const W = box.clientWidth;
        const near = p.x > W - 90 && p.y > box.clientHeight - 90;
        if (near && !s.peek && !turn) {
          s.peek = true;
          begin(1, box.clientHeight);
        } else if (!near && s.peek && s.rig && !s.anim) {
          animate(s.rig.C, { dur: 260, done: settle });
        }
      }}
      onPointerLeave={(e) => {
        const s = g.current;
        if (e.pointerType === 'mouse' && s.peek && !s.drag && s.rig) animate(s.rig.C, { dur: 260, done: settle });
      }}
    >
      {turn && layer && createPortal(
        <div className={styles.deck} data-spread="">
          <div className={styles.sheet} data-role="top">
            <div className={styles.clip} ref={lifted}>
              <div className={styles.inner}>{flap}</div>
            </div>
          </div>
        </div>, layer,
      )}
      {keys.map((key) => {
        const role = !turn ? 'solo' : key === earlier ? 'top' : 'under';
        const live = key === pageKey;
        return (
          <div key={key} className={styles.sheet} data-role={role} inert={!live} aria-hidden={live ? undefined : true}>
            <div className={styles.clip}>
              <div className={styles.inner}>
                {role === 'top' &&
                  (spread ? (
                    <>
                      <span className={styles.paper} data-side="left" />
                      <span className={styles.paper} data-side="right" />
                    </>
                  ) : (
                    <span className={styles.paper} />
                  ))}
                {render(key, { live })}
                {role === 'top' && !layer && flap}
              </div>
            </div>
          </div>
        );
      })}
      {turn && (
        <span className={styles.castBounds} aria-hidden="true">
          <span ref={cast} className={styles.cast} />
        </span>
      )}
    </div>
  );
}

/** A sheet bound at the rings can't tear: its corner stays within reach of the binding. */
function clampCorner(P: Vec, r: Rig): Vec {
  let { x, y } = P;
  const R = r.W - r.h;
  const sx = x - r.h;
  const sy = y - r.C.y;
  const ds = Math.hypot(sx, sy);
  if (ds > R) {
    x = r.h + (sx * R) / ds;
    y = r.C.y + (sy * R) / ds;
  }
  const oy = r.H - r.C.y;
  const D = Math.hypot(R, r.H);
  const tx = x - r.h;
  const ty = y - oy;
  const dt = Math.hypot(tx, ty);
  if (dt > D) {
    x = r.h + (tx * D) / dt;
    y = oy + (ty * D) / dt;
  }
  return { x, y };
}

/**
 * The sheet folded so that its corner C lies at P: the fold is the line halfway
 * between them. `near` keeps the angle continuous from one keyframe to the next;
 * `flat` gives a fold right at the corner (nothing turned) at that angle.
 */
function pose(P: Vec, r: Rig, near: number | null, flat = false): Pose | null {
  const { C, H, k, L, x0 } = r;
  const dx = P.x - C.x;
  const dy = P.y - C.y;
  const dist = flat ? 0 : Math.hypot(dx, dy);
  if (!flat && dist < 0.5) return null;
  let th = flat ? (near ?? Math.PI) : Math.atan2(dy, dx);
  if (near !== null) th += Math.round((near - th) / (2 * Math.PI)) * 2 * Math.PI;
  const mx = (C.x + P.x) / 2;
  const my = (C.y + P.y) / 2;
  const depth = dist / 2;
  const prog = Math.min(1, dist / Math.hypot(r.E.x - C.x, r.E.y - C.y));
  // A quarter circle uses πr/2 of paper but projects only r. Move the
  // silhouette inward by that difference, keeping the grabbed corner at P.
  const lift = Math.sin(Math.PI * prog);
  const radius = Math.min(depth * 0.45, Math.min(58, (C.x - r.h) * 0.16) * lift);
  const inset = (Math.PI / 2 - 1) * radius;
  const fx = mx + Math.cos(th) * inset;
  const fy = my + Math.sin(th) * inset;
  const band = Math.max(0.01, Math.min(depth - inset, radius * 2.8));
  const w = 3 + radius * 1.55;
  const strength = Math.sqrt(lift);
  // A warm light high on the left grazes the roll as its axis rotates.
  const light = strength * (0.83 - 0.16 * Math.sin(th) - 0.07 * Math.cos(th));
  return {
    th,
    clip: `translate(${fx}px,${fy}px) rotate(${th}rad) scale(${k}) translate(0px,${-H / 2}px)`,
    inner: `translate(0px,${H / 2}px) scale(${1 / k}) rotate(${-th}rad) translate(${-fx}px,${-fy}px)`,
    // The back: the sheet mirrored across the fold.
    flap: `translate(${mx - x0}px,${my}px) rotate(${th}rad) scaleX(-1) rotate(${-th}rad) translate(${x0 - mx}px,${-my}px)`,
    // In the mirrored flap's coordinates the roll moves the opposite way.
    light: Math.min(1, light),
    shade: `translate(${2 * mx - fx - x0}px,${2 * my - fy}px) rotate(${th}rad) scaleX(${band / 100}) translate(-100px,${-L / 2}px)`,
    // Its shadow on the page below: widest mid-turn, gone as it lies flat again.
    cast: `translate(${fx}px,${fy}px) rotate(${th}rad) scaleX(${w / 100}) translate(-100px,${-L / 2}px)`,
    shadow: strength,
  };
}
