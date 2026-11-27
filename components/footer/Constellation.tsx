import Link from "next/link";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";

import { shuffled, type CollageItem, type CollagePool } from "./footerLogic";
import { track } from "./footerTrack";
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
} from "./orbit";
import { useFooterCollage } from "./useFooterNominations";
import s from "./siteFooter.module.css";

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
  item: CollageItem;
  prev?: CollageItem;
  shown: boolean;
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Rings() {
  return (
    <svg className={s.rings} viewBox={`0 0 ${SKY.w} ${SKY.h}`} aria-hidden="true" focusable="false">
      <defs>
        {/* Faint at the back of each ring, firmer at the front. */}
        <linearGradient id="site-footer-ring" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={s.ringBack} />
          <stop offset="1" className={s.ringFront} />
        </linearGradient>
      </defs>
      <g transform={`rotate(${SKY.tiltDeg} ${SKY.cx} ${SKY.cy})`}>
        {ORBITS.map((o) => (
          <ellipse key={o.rx} cx={SKY.cx} cy={SKY.cy} rx={o.rx} ry={o.ry} />
        ))}
      </g>
    </svg>
  );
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
  // new item. The callbacks ride in a ref so this runs per item, not per render.
  const imgRef = useRef<HTMLImageElement>(null);
  const handlers = useRef({ onLoaded, onFailed });
  handlers.current = { onLoaded, onFailed };
  const itemKey = entry?.item.key;
  useEffect(() => {
    const node = imgRef.current;
    if (!itemKey || !node || !node.complete) return;
    if (node.naturalWidth > 0) handlers.current.onLoaded();
    else handlers.current.onFailed();
  }, [itemKey]);

  // The frame appears with its first picture, staggered, and then stays.
  const framed = Boolean(entry && (entry.shown || entry.prev));

  return (
    // The outer span is positioned by the orbit loop and never remounts.
    <span ref={setEl} className={s.rider}>
      {entry ? (
        <Link
          href={entry.item.href}
          prefetch={false}
          tabIndex={-1}
          draggable={false}
          className={s.riderLink}
          onPointerEnter={() => onHover(true)}
          onPointerLeave={() => onHover(false)}
          onClick={() => track("footer_navigation", "footer", entry.item.href, { element: "constellation", label: entry.item.name })}
        >
          <span
            className={`${s.riderFrame} ${kind === "face" ? s.riderFace : s.riderShow} ${framed ? s.riderOn : ""}`}
            style={{ transitionDelay: `${index * 70}ms, 0ms` }}
          >
            <span className={s.riderGap}>
              <span className={s.riderPic}>
                {entry.prev ? (
                  // eslint-disable-next-line @next/next/no-img-element -- proxied, sized by the rider
                  <img key={entry.prev.key} className={`${s.riderImg} ${s.riderImgOn}`} src={entry.prev.src} alt="" draggable={false} />
                ) : null}
                {/* eslint-disable-next-line @next/next/no-img-element -- proxied, sized by the rider */}
                <img
                  key={entry.item.key}
                  ref={imgRef}
                  className={`${s.riderImg} ${entry.shown ? s.riderImgOn : ""}`}
                  src={entry.item.src}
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
        </Link>
      ) : null}
    </span>
  );
}

function Riders({ boxRef, pool }: { boxRef: React.RefObject<HTMLDivElement | null>; pool: CollagePool }) {
  // Shuffled once per visit, so the footer does not open on the same faces.
  const queues = useMemo(() => ({ face: shuffled(pool.faces), show: shuffled(pool.shows) }), [pool]);
  const cursor = useRef({ face: 0, show: 0 });
  const [entries, setEntries] = useState<(Slotted | undefined)[]>([]);

  const els = useRef<(HTMLSpanElement | null)[]>(RIDERS.map(() => null));
  const angles = useRef<number[]>(RIDERS.map(phaseRadians));
  const unit = useRef(1);
  const hovered = useRef(false);
  const visible = useRef(false);
  // Pictures that failed this visit are never asked for again. Without this a
  // failure (a rotted avatar, or the image rate limit's 429) sent the rider to
  // the next picture, the queue wrapped round to the failed ones, and the loop
  // fired thousands of image requests in seconds, keeping the visitor
  // rate-limited for every image on the page.
  const dead = useRef(new Set<string>());

  /** The next picture of this kind that no rider is showing, or fading from. */
  const next = useCallback(
    (kind: RiderKind, current: (Slotted | undefined)[]): CollageItem | undefined => {
      const taken = new Set<string>();
      for (const e of current) {
        if (!e) continue;
        taken.add(e.item.key);
        if (e.prev) taken.add(e.prev.key);
      }
      const q = queues[kind];
      for (let n = 0; n < q.length; n++) {
        const item = q[cursor.current[kind] % q.length];
        cursor.current[kind] += 1;
        if (!taken.has(item.key) && !dead.current.has(item.key)) return item;
      }
      return undefined;
    },
    [queues],
  );

  useEffect(() => {
    const filled: (Slotted | undefined)[] = [];
    for (const rider of RIDERS) {
      const item = next(rider.kind, filled);
      filled.push(item ? { item, shown: false } : undefined);
    }
    setEntries(filled);
  }, [next]);

  const loaded = useCallback((i: number) => {
    setEntries((prev) => {
      const e = prev[i];
      if (!e || e.shown) return prev;
      const out = prev.slice();
      out[i] = { ...e, shown: true };
      return out;
    });
    // Once the new picture has faded in, drop the one under it.
    window.setTimeout(() => {
      setEntries((prev) => {
        const e = prev[i];
        if (!e || !e.prev || !e.shown) return prev;
        const out = prev.slice();
        out[i] = { item: e.item, shown: true };
        return out;
      });
    }, FADE_MS + 100);
  }, []);

  const failed = useCallback(
    (i: number) => {
      setEntries((prev) => {
        const e = prev[i];
        if (!e) return prev;
        dead.current.add(e.item.key);
        const out = prev.slice();
        if (e.prev) {
          // A broken replacement: keep the picture that was there.
          out[i] = { item: e.prev, shown: true };
        } else {
          // Left empty; the swap timer refills it, one slot per tick, so a run of
          // failures (the image rate limit's 429s) never becomes a burst.
          out[i] = undefined;
        }
        return out;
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
    const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => {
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
  // and nobody is pointing at it. Timers, not animation frames (g50).
  useEffect(() => {
    if (reducedMotion()) return;
    const id = window.setInterval(() => {
      if (hovered.current || !visible.current || document.hidden) return;
      setEntries((prev) => {
        // An emptied slot (its picture failed) is refilled before anything swaps.
        for (let i = 0; i < prev.length; i++) {
          if (prev[i]) continue;
          const item = next(RIDERS[i].kind, prev);
          if (!item) continue;
          const out = prev.slice();
          out[i] = { item, shown: false };
          return out;
        }
        const settled = prev.map((e, i) => (e && e.shown && !e.prev ? i : -1)).filter((i) => i >= 0);
        if (!settled.length) return prev;
        const i = settled[Math.floor(Math.random() * settled.length)];
        const item = next(RIDERS[i].kind, prev);
        if (!item) return prev;
        const out = prev.slice();
        out[i] = { item, prev: prev[i]!.item, shown: false };
        return out;
      });
    }, SWAP_MS);
    return () => window.clearInterval(id);
  }, [next]);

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

function withoutNames(pool: CollagePool, names: string[]): CollagePool {
  if (!names.length) return pool;
  const out = new Set(names.map((n) => n.trim().toLowerCase()));
  const faces = pool.faces.filter((f) => !out.has(f.name.trim().toLowerCase()));
  const shows = pool.shows.filter((f) => !out.has(f.name.trim().toLowerCase()));
  // Never thin the pool below what the orbits hold.
  const need = (kind: RiderKind) => RIDERS.filter((r) => r.kind === kind).length;
  return {
    faces: faces.length >= need("face") ? faces : pool.faces,
    shows: shows.length >= need("show") ? shows : pool.shows,
  };
}

function LiveRiders({ boxRef, near, exclude }: { boxRef: React.RefObject<HTMLDivElement | null>; near: boolean; exclude: string[] }) {
  const { data } = useFooterCollage(near);
  const excludeKey = exclude.join("\u0000");
  const pool = useMemo(
    () => (data ? withoutNames(data, excludeKey ? excludeKey.split("\u0000") : []) : null),
    [data, excludeKey],
  );
  if (!pool || (!pool.faces.length && !pool.shows.length)) return null;
  return <Riders boxRef={boxRef} pool={pool} />;
}

/**
 * Trending speakers and shows riding slow, tilted orbits around the dLogos
 * wordmark. Each one links to its page, grows under the pointer, and holds still
 * while pointed at. Decorative for assistive tech: every destination is also
 * reachable from the footer's own links. The rings and the core render at
 * once; the riders arrive when the footer nears the viewport. Where no
 * QueryClient is mounted (the bare preview routes) only the rings render.
 *
 * `exclude` keeps names the strip below already carries out of the sky.
 */
export function Constellation({ exclude = [] }: { exclude?: string[] }) {
  const client = useContext(QueryClientContext);
  const boxRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (e) => {
        if (e.some((x) => x.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "900px 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={boxRef} className={s.sky} aria-hidden="true">
      <span className={s.halo} />
      <Rings />
      {/* The center of the sky is the brand: the header's own wordmark. */}
      <span className={s.coreMark}>dLogos</span>
      {client ? <LiveRiders boxRef={boxRef} near={near} exclude={exclude} /> : null}
    </div>
  );
}
