import { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import s from "./field.module.css";
import { Mark } from "./Marks";
import type { FieldNodeSnapshot } from "./fieldEngine";
import { lerpToward, markFrame, spiralSlots, type VortexMark } from "./vortexLogic";

/**
 * Copied from `prototypes/vision-2/components/NodeVortexLayer.tsx` (see
 * vortexLogic.ts). Unchanged except the import paths.
 *
 * The DOM layer over the canvas field: one invisible hit target per node orb,
 * and one vortex of marks per node that spirals out of the orb when the orb is
 * hovered, focused, or tapped, and once for a beat when the node fades into the
 * field. The engine calls `update` once per frame with the orbs' positions;
 * everything here is written to refs, no React state per frame.
 *
 * Under prefers-reduced-motion a vortex opens instantly and does not spin.
 */

export interface NodeVortexHandle {
  update(nodes: FieldNodeSnapshot[], dt: number, radius: number, unit: number): void;
}

interface Props {
  /** One roster per node, in node order. */
  groups: VortexMark[][];
  labels: string[];
  reduced: boolean;
  coarse: boolean;
  onHover: (i: number | null) => void;
  /** The orb's accessible name, from its label. Defaults to the vision page's (the orb opens a field of people). */
  hitLabel?: (label: string) => string;
}

const MARK_SIZE: Record<VortexMark["kind"], number> = {
  speaker: 50,
  show: 46,
  fan: 38,
  beneficiary: 42,
  sponsor: 40,
};

/** How long a vortex stays open after its node joins the field. */
const JOIN_BURST_S = 2.8;

export const NodeVortexLayer = forwardRef<NodeVortexHandle, Props>(function NodeVortexLayer(
  { groups, labels, reduced, coarse, onHover, hitLabel = (label) => `${label}. Show who is in this field.` },
  ref
) {
  const hitRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const markRefs = useRef<(HTMLDivElement | null)[][]>(groups.map(() => []));
  const slots = useMemo(() => groups.map((g) => spiralSlots(g.length)), [groups]);
  const st = useRef({
    t: 0,
    p: groups.map(() => 0),
    spin: groups.map(() => 0),
    hover: groups.map(() => false),
    pinned: groups.map(() => false),
    burstUntil: groups.map(() => -1),
    prevOn: groups.map(() => 0),
  });

  useImperativeHandle(
    ref,
    () => ({
      update(nodes, dt, radius, unit) {
        const S = st.current;
        S.t += dt;
        for (let i = 0; i < groups.length; i++) {
          const node = nodes[i];
          if (!node) continue;
          const on = node.on;
          // A node that just faded in shows its field once (the founding two
          // included, since they arrive with the "two nodes" step), so the
          // hover is discoverable.
          if (!reduced && on > 0.5 && S.prevOn[i] <= 0.5 && S.t > 0.5) S.burstUntil[i] = S.t + JOIN_BURST_S;
          S.prevOn[i] = on;
          const bursting = !reduced && S.t > S.burstUntil[i] - JOIN_BURST_S && S.t < S.burstUntil[i];
          const target = S.hover[i] || S.pinned[i] || bursting ? 1 : 0;
          if (reduced) {
            S.p[i] = target;
          } else {
            S.p[i] = lerpToward(S.p[i], target, dt, 7);
            // A hovered field turns at a third of its pace, so a reader can
            // settle on one face (TJ, 2026-09-02).
            S.spin[i] += dt * 0.8 * (0.15 + 1.1 * S.p[i]) * (S.hover[i] ? 0.32 : 1);
          }
          const hit = hitRefs.current[i];
          if (hit) {
            // Wide on purpose: an orb drifts about 40px/s, so a cursor parked on
            // it must not fall off the target for a few seconds.
            const size = Math.max(72, radius * 6.8);
            hit.style.width = `${size}px`;
            hit.style.height = `${size}px`;
            hit.style.transform = `translate(${node.x - size / 2}px, ${node.y - size / 2}px)`;
            hit.style.pointerEvents = on > 0.5 ? "auto" : "none";
            hit.style.opacity = on > 0.5 ? "1" : "0";
            // Readable state for verification scripts; nothing styles on it.
            hit.dataset.open = S.p[i].toFixed(2);
            hit.dataset.hover = S.hover[i] ? "1" : "0";
          }
          const marks = markRefs.current[i];
          const n = groups[i].length;
          for (let j = 0; j < n; j++) {
            const el = marks[j];
            if (!el) continue;
            const f = markFrame(slots[i][j], j, n, S.p[i], S.spin[i], reduced ? 0 : S.t, unit);
            el.style.transform = `translate(-50%,-50%) translate(${node.x + f.x}px,${node.y + f.y}px) scale(${f.scale})`;
            el.style.opacity = String(f.opacity * Math.min(1, on * 1.4));
            // An open mark takes the pointer so its name can show on hover;
            // moving from the orb onto a mark keeps the field open.
            el.style.pointerEvents = S.p[i] > 0.9 ? "auto" : "none";
          }
        }
      },
    }),
    [groups, slots, reduced]
  );

  const setHover = (i: number, v: boolean) => {
    st.current.hover[i] = v;
    onHover(v ? i : null);
  };

  /**
   * A leave that lands on this node's own hit target or one of its marks is
   * not a leave. Marks orbit through the hit box, so under a parked cursor
   * a passing mark takes the pointer, the button hears a leave, and when the
   * mark moves on nothing re-enters (no pointer motion, no enter event): the
   * field would collapse under a still mouse.
   */
  const leaveNode = (i: number, to: EventTarget | null) => {
    const ours =
      to instanceof Node &&
      (Boolean(hitRefs.current[i]?.contains(to)) || markRefs.current[i].some((el) => Boolean(el?.contains(to))));
    if (!ours) setHover(i, false);
  };

  return (
    <div className={s.vortexLayer}>
      {groups.map((g, i) =>
        g.map((m, j) => (
          <div
            key={`${m.kind}-${j}`}
            ref={(el) => {
              markRefs.current[i][j] = el;
            }}
            className={s.nodeMark}
            style={{ "--mk": `${MARK_SIZE[m.kind]}px` } as React.CSSProperties}
            aria-hidden="true"
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setHover(i, true);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" && !st.current.hover[i]) setHover(i, true);
            }}
            onPointerLeave={(e) => leaveNode(i, e.relatedTarget)}
          >
            <Mark mark={m} />
            <span className={s.markName}>{m.name}</span>
          </div>
        ))
      )}
      {groups.map((_, i) => (
        <button
          key={labels[i]}
          ref={(el) => {
            hitRefs.current[i] = el;
          }}
          type="button"
          className={s.nodeHit}
          aria-label={hitLabel(labels[i])}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setHover(i, true);
          }}
          onPointerMove={(e) => {
            // An orb can drift under a parked cursor, where no enter fires.
            if (e.pointerType === "mouse" && !st.current.hover[i]) setHover(i, true);
          }}
          onPointerLeave={(e) => leaveNode(i, e.relatedTarget)}
          onFocus={() => setHover(i, true)}
          onBlur={() => setHover(i, false)}
          onClick={() => {
            const S = st.current;
            S.pinned[i] = !S.pinned[i];
            // A tap is the only way in on touch, so it also counts as hover
            // for the engine's glow.
            if (coarse) onHover(S.pinned[i] ? i : null);
          }}
        >
          <span className={s.nodeLabel}>{labels[i]}</span>
        </button>
      ))}
    </div>
  );
});
