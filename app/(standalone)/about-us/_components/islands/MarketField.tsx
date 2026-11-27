"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { FieldEngine } from "../../../links/_components/field/fieldEngine";
import { NodeVortexLayer, type NodeVortexHandle } from "../../../links/_components/field/NodeVortexLayer";
import { FIELD_NODE_KEYS, NODE_COLORS } from "../../../links/_components/field/nodeColors";
import type { VortexMark } from "../../../links/_components/field/vortexLogic";
import { clusterPlace } from "../../_lib/marketField";
import s from "../about.module.css";

/**
 * The discourse market's orb field: the vision page's five orbs, drawn by
 * /links' engine (`links/_components/field`) as the vision page's cluster
 * (`_lib/marketField.ts`), on this page's own dark. Loaded by `MarketStage`
 * once the section nears the viewport.
 *
 * - The orbs carry no people. On the vision page a hovered orb spirals out a
 *   field of faces; here that would be forty more image-optimizer requests
 *   beside the footer's own, eating the firewall's 200 per 10 seconds. An orb
 *   here answers with its role's caption instead (`onHover` → the stage).
 * - The loop runs only while the field is on screen. Reduced motion: one
 *   settled frame, redrawn when a role is chosen.
 */

/** The page's dark (`--bg`), so the canvas has no edge against the section. */
const BASE = [14, 11, 22] as const;

export interface MarketFieldHandle {
  /** Make orb `i` speak louder (the chosen role), or none. */
  glow(i: number | null): void;
}

export interface MarketFieldProps {
  /** The role names, in FIELD_NODE_KEYS order. */
  labels: string[];
  hitHint: string;
  onHover: (i: number | null) => void;
}

export const MarketField = forwardRef<MarketFieldHandle, MarketFieldProps>(function MarketField(
  { labels, hitHint, onHover },
  ref,
) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<NodeVortexHandle>(null);
  const engineRef = useRef<FieldEngine | null>(null);
  const reducedRef = useRef(false);
  const [env, setEnv] = useState({ reduced: false, coarse: false });

  const groups = useMemo<VortexMark[][]>(() => FIELD_NODE_KEYS.map(() => []), []);

  useImperativeHandle(
    ref,
    () => ({
      glow(i) {
        const engine = engineRef.current;
        if (!engine) return;
        engine.setHover(i);
        if (reducedRef.current) engine.drawOnce();
      },
    }),
    [],
  );

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(hover: none)").matches;
    reducedRef.current = reduced;
    setEnv({ reduced, coarse });

    let engine: FieldEngine;
    try {
      engine = new FieldEngine(canvas, {
        nodes: FIELD_NODE_KEYS.map((key) => ({ c: NODE_COLORS[key] })),
        place: (i, t, W, H) => clusterPlace(i, t, W, H),
        palette: "dark",
        base: BASE,
        // The vision page's pace, 20% under the original export.
        tempo: 0.8,
        onFrame: (nodes, dt, radius) => layerRef.current?.update(nodes, dt, radius, 0),
      });
    } catch {
      return undefined;
    }
    engineRef.current = engine;

    const ro = new ResizeObserver(() => {
      engine.resize();
      if (reduced) engine.renderStatic();
    });
    ro.observe(box);

    let io: IntersectionObserver | null = null;
    if (reduced) {
      engine.renderStatic();
    } else {
      io = new IntersectionObserver(([entry]) => (entry?.isIntersecting ? engine.start() : engine.stop()));
      io.observe(box);
    }

    return () => {
      io?.disconnect();
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <div ref={boxRef} className={s.marketField}>
      <canvas ref={canvasRef} className={s.marketCanvas} aria-hidden="true" />
      <NodeVortexLayer
        ref={layerRef}
        groups={groups}
        labels={labels}
        reduced={env.reduced}
        coarse={env.coarse}
        onHover={onHover}
        hitLabel={(label) => `${label}. ${hitHint}`}
      />
    </div>
  );
});
