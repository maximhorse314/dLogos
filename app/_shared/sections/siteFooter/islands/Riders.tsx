"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { SiteLink } from "../../../primitives/SiteLink";
import { tracked } from "../../../primitives/delegated";
import { shuffled, type SkyItem, type SkyPool } from "../footerLogic";
import {
  ORBITS,
  RIDERS,
  SKY,
  opacityAt,
  phaseRadians,
  radiansPerSecond,
  riderPoint,
  scaleAt,
  type RiderKind,
} from "../orbit";
import s from "../siteFooter.module.css";

/**
 * The constellation's marks: `components/footer/Constellation.tsx`'s riders,
 * copied. Positions are written straight to the DOM each animation frame;
 * React state only holds which picture each rider shows. The pool arrives from
 * the server with optimized `src`/`srcSet`; clicks are tracked by
 * `FooterEffects` through the links' `tracked(...)` attributes.
 */

/** About every SWAP_MS one picture is replaced; the new one cross-fades in over FADE_MS. */
const SWAP_MS = 3200;
const FADE_MS = 1400;
/** Below this width the marks are drawn larger against their orbits, so a phone gets faces, not dots. */
const COMPACT_BELOW = 520;
const COMPACT_BOOST = 1.15;

/**
 * What one rider holds. Its frame (ring or plate) never fades out: only the
 * picture inside it changes, and `prev` stays underneath until the new one has
 * faded in.
 */
interface Slotted {
  item: SkyItem;
  prev?: SkyItem;
  shown: boolean;
}

type Queues = Record<RiderKind, SkyItem[]>;
type Cursor = Record<RiderKind, number>;

/**
 * Every picture the riders hold, plus where each queue's cursor is and which
 * pictures failed: one state, so a fill or a swap is a pure step from the last.
 */
interface Sky {
  /** The queues the riders were filled from (null: not filled yet). */
  filledFrom: Queues | null;
  entries: (Slotted | undefined)[];
  cursor: Cursor;
  // Pictures that failed this visit are never asked for again. Without this a
  // failure (a rotted avatar, or the image rate limit's 429) sent the rider to
  // the next picture, the queue wrapped round to the failed ones, and the loop
  // fired thousands of image requests in seconds, keeping the visitor
  // rate-limited for every image on the page.
  dead: ReadonlySet<string>;
}

const EMPTY_SKY: Sky = { filledFrom: null, entries: [], cursor: { face: 0, show: 0 }, dead: new Set() };

/**
 * The next picture of this kind that no rider is showing, or fading from, and
 * the cursor after it (moved past every picture looked at, taken or not).
 */
function nextPicture(
  queues: Queues,
  kind: RiderKind,
  current: (Slotted | undefined)[],
  cursor: Cursor,
  dead: ReadonlySet<string>,
): { item: SkyItem | undefined; cursor: Cursor } {
  const taken = new Set<string>();
  for (const e of current) {
    if (!e) continue;
    taken.add(e.item.key);
    if (e.prev) taken.add(e.prev.key);
  }
  const q = queues[kind];
  let at = cursor[kind];
  for (let n = 0; n < q.length; n++) {
    const item = q[at % q.length];
    at += 1;
    if (!taken.has(item.key) && !dead.has(item.key)) return { item, cursor: { ...cursor, [kind]: at } };
  }
  return { item: undefined, cursor: { ...cursor, [kind]: at } };
}

/** Every rider takes its first picture from these queues; the cursor and the failed pictures carry over. */
function fill(sky: Sky, queues: Queues): Sky {
  const entries: (Slotted | undefined)[] = [];
  let cursor = sky.cursor;
  for (const rider of RIDERS) {
    const next = nextPicture(queues, rider.kind, entries, cursor, sky.dead);
    cursor = next.cursor;
    entries.push(next.item ? { item: next.item, shown: false } : undefined);
  }
  return { ...sky, filledFrom: queues, entries, cursor };
}

/** One swap tick: an emptied slot is refilled first, else one settled picture is replaced. */
function swapOne(sky: Sky, queues: Queues): Sky {
  const prev = sky.entries;
  let cursor = sky.cursor;
  // An emptied slot (its picture failed) is refilled before anything swaps.
  for (let i = 0; i < prev.length; i++) {
    if (prev[i]) continue;
    const next = nextPicture(queues, RIDERS[i].kind, prev, cursor, sky.dead);
    cursor = next.cursor;
    if (!next.item) continue;
    const out = prev.slice();
    out[i] = { item: next.item, shown: false };
    return { ...sky, entries: out, cursor };
  }
  const settled = prev.map((e, i) => (e && e.shown && !e.prev ? i : -1)).filter((i) => i >= 0);
  if (!settled.length) return cursor === sky.cursor ? sky : { ...sky, cursor };
  const i = settled[Math.floor(Math.random() * settled.length)];
  const next = nextPicture(queues, RIDERS[i].kind, prev, cursor, sky.dead);
  if (!next.item) return { ...sky, cursor: next.cursor };
  const out = prev.slice();
  out[i] = { item: next.item, prev: prev[i]!.item, shown: false };
  return { ...sky, entries: out, cursor: next.cursor };
}

const noopSubscribe = () => () => {};

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function RiderMark({
  index,
  kind,
  entry,
  setEl,
  onLoaded,
  onFailed,
  onHover,
}: {
  index: number;
  kind: RiderKind;
  entry: Slotted | undefined;
  setEl: (el: HTMLSpanElement | null) => void;
  onLoaded: () => void;
  onFailed: () => void;
  onHover: (on: boolean) => void;
}) {
  // A cached image can finish before React attaches onLoad, so check once per
  // new item. The callbacks are an effect event so this runs per item, not per render.
  const imgRef = useRef<HTMLImageElement>(null);
  const settled = useEffectEvent((ok: boolean) => (ok ? onLoaded() : onFailed()));
  const itemKey = entry?.item.key;
  useEffect(() => {
    const node = imgRef.current;
    if (!itemKey || !node || !node.complete) return;
    settled(node.naturalWidth > 0);
  }, [itemKey]);

  // The frame appears with its first picture, staggered, and then stays.
  const framed = Boolean(entry && (entry.shown || entry.prev));

  return (
    // The outer span is positioned by the orbit loop and never remounts.
    <span ref={setEl} className={s.rider}>
      {entry ? (
        <SiteLink
          href={entry.item.href}
          tabIndex={-1}
          draggable={false}
          className={s.riderLink}
          onPointerEnter={() => onHover(true)}
          onPointerLeave={() => onHover(false)}
          {...tracked("footer_navigation", "footer", { element: "constellation", label: entry.item.name })}
        >
          <span
            className={`${s.riderFrame} ${kind === "face" ? s.riderFace : s.riderShow} ${framed ? s.riderOn : ""}`}
            style={{ transitionDelay: `${index * 70}ms, 0ms` }}
          >
            <span className={s.riderGap}>
              <span className={s.riderPic}>
                {entry.prev ? (
                  // eslint-disable-next-line @next/next/no-img-element -- optimizer URLs from getImageProps, sized by the rider
                  <img
                    key={entry.prev.key}
                    className={`${s.riderImg} ${s.riderImgOn}`}
                    src={entry.prev.src}
                    srcSet={entry.prev.srcSet}
                    alt=""
                    draggable={false}
                  />
                ) : null}
                {/* eslint-disable-next-line @next/next/no-img-element -- optimizer URLs from getImageProps, sized by the rider */}
                <img
                  key={entry.item.key}
                  ref={imgRef}
                  className={`${s.riderImg} ${entry.shown ? s.riderImgOn : ""}`}
                  src={entry.item.src}
                  srcSet={entry.item.srcSet}
                  alt=""
                  decoding="async"
                  draggable={false}
                  onLoad={onLoaded}
                  onError={onFailed}
                />
              </span>
            </span>
          </span>
          <span className={s.riderName}>{entry.item.name}</span>
        </SiteLink>
      ) : null}
    </span>
  );
}

export interface RidersProps {
  boxRef: React.RefObject<HTMLDivElement | null>;
  pool: SkyPool;
}

export function Riders({ boxRef, pool }: RidersProps) {
  // Shuffled once per visit, so the footer does not open on the same faces.
  const queues = useMemo<Queues>(() => ({ face: shuffled(pool.faces), show: shuffled(pool.shows) }), [pool]);
  const [sky, setSky] = useState<Sky>(EMPTY_SKY);
  const entries = sky.entries;

  // The shuffle is the browser's: the server and the hydrating render show no
  // pictures, then the riders take theirs (again whenever the pool changes).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (hydrated && sky.filledFrom !== queues) setSky(fill(sky, queues));

  const els = useRef<(HTMLSpanElement | null)[]>(RIDERS.map(() => null));
  const angles = useRef<number[]>(RIDERS.map(phaseRadians));
  const unit = useRef(1);
  const hovered = useRef(false);
  const visible = useRef(false);

  const loaded = useCallback((i: number) => {
    setSky((sky) => {
      const e = sky.entries[i];
      if (!e || e.shown) return sky;
      const out = sky.entries.slice();
      out[i] = { ...e, shown: true };
      return { ...sky, entries: out };
    });
    // Once the new picture has faded in, drop the one under it.
    window.setTimeout(() => {
      setSky((sky) => {
        const e = sky.entries[i];
        if (!e || !e.prev || !e.shown) return sky;
        const out = sky.entries.slice();
        out[i] = { item: e.item, shown: true };
        return { ...sky, entries: out };
      });
    }, FADE_MS + 100);
  }, []);

  const failed = useCallback(
    (i: number) => {
      setSky((sky) => {
        const e = sky.entries[i];
        if (!e) return sky;
        const dead = new Set(sky.dead).add(e.item.key);
        const out = sky.entries.slice();
        if (e.prev) {
          // A broken replacement: keep the picture that was there.
          out[i] = { item: e.prev, shown: true };
        } else {
          // Left empty; the swap timer refills it, one slot per tick, so a run of
          // failures (the image rate limit's 429s) never becomes a burst.
          out[i] = undefined;
        }
        return { ...sky, entries: out, dead };
      });
    },
    [],
  );

  /* ── Orbit: positions are written straight to the DOM each frame. ───── */

  const layout = useCallback(() => {
    const box = boxRef.current;
    if (!box || !box.clientWidth) return;
    unit.current = box.clientWidth / SKY.w;
    const boost = box.clientWidth < COMPACT_BELOW ? COMPACT_BOOST : 1;
    RIDERS.forEach((r, i) => {
      const el = els.current[i];
      if (el) el.style.width = `${(r.d * unit.current * boost).toFixed(1)}px`;
    });
  }, [boxRef]);

  const place = useCallback(() => {
    const u = unit.current;
    RIDERS.forEach((r, i) => {
      const el = els.current[i];
      if (!el) return;
      const p = riderPoint(ORBITS[r.orbit], angles.current[i]);
      el.style.transform = `translate3d(${(p.x * u).toFixed(1)}px, ${(p.y * u).toFixed(1)}px, 0) translate(-50%, -50%) scale(${scaleAt(p.depth).toFixed(3)})`;
      // The wordmark sits at 60: riders behind it pass under it.
      el.style.zIndex = String(10 + Math.round(p.depth * 100));
      el.style.opacity = opacityAt(p.depth).toFixed(3);
    });
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    layout();
    place();
    const ro =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            layout();
            place();
          });
    ro?.observe(box);

    const still = reducedMotion();
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (!hovered.current) {
        RIDERS.forEach((r, i) => {
          angles.current[i] += radiansPerSecond(ORBITS[r.orbit]) * dt;
        });
        place();
      }
      raf = window.requestAnimationFrame(tick);
    };
    const start = () => {
      if (still || raf) return;
      last = 0;
      raf = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    // Only turns while it can be seen.
    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "undefined") {
      visible.current = true;
      start();
    } else {
      io = new IntersectionObserver(([e]) => {
        visible.current = e.isIntersecting;
        if (e.isIntersecting) start();
        else stop();
      });
      io.observe(box);
    }
    return () => {
      stop();
      ro?.disconnect();
      io?.disconnect();
    };
  }, [boxRef, layout, place]);

  // Replace one picture at a time, only while the constellation is on screen
  // and nobody is pointing at it. Timers, not animation frames.
  useEffect(() => {
    if (reducedMotion()) return;
    const id = window.setInterval(() => {
      if (hovered.current || !visible.current || document.hidden) return;
      setSky((sky) => swapOne(sky, queues));
    }, SWAP_MS);
    return () => window.clearInterval(id);
  }, [queues]);

  // Leaving the constellation always releases the pause, even if the rider
  // under the pointer was swapped out from beneath it.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const release = () => {
      hovered.current = false;
    };
    box.addEventListener("pointerleave", release);
    return () => box.removeEventListener("pointerleave", release);
  }, [boxRef]);

  return (
    <>
      {RIDERS.map((rider, i) => (
        <RiderMark
          key={i}
          index={i}
          kind={rider.kind}
          entry={entries[i]}
          setEl={(el) => {
            els.current[i] = el;
          }}
          onLoaded={() => loaded(i)}
          onFailed={() => failed(i)}
          onHover={(on) => {
            hovered.current = on;
          }}
        />
      ))}
    </>
  );
}
