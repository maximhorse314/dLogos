"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FieldEngine, type FieldPalette } from "./fieldEngine";
import { NodeVortexLayer, type NodeVortexHandle } from "./NodeVortexLayer";
import { FIELD_NODES } from "./roster";
import { vortexUnit } from "./vortexLogic";
import s from "./field.module.css";

/**
 * The discourse market around the /links card on desktop: the vision page's
 * five orbs (speakers, shows, fans, beneficiaries, sponsors) floating in the
 * margins either side of the card. Hovering an orb spirals its people out,
 * clicking pins it open, as on the vision page.
 *
 * The canvas is fixed to the viewport and the card scrolls over it, so the
 * orbs never pass behind the card. Each orb's anchor comes from the card's
 * real edges (`[data-links-card]`), measured on resize, never per frame.
 */
export function DiscourseField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<NodeVortexHandle>(null);
  const engineRef = useRef<FieldEngine | null>(null);
  const [env, setEnv] = useState({ reduced: false, coarse: false });

  const groups = useMemo(() => FIELD_NODES.map((n) => n.marks), []);
  const labels = useMemo(() => FIELD_NODES.map((n) => n.label), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(hover: none)").matches;
    setEnv({ reduced, coarse });
    const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const palette = (): FieldPalette => (darkQuery.matches ? "dark" : "light");

    // The card's horizontal edges in viewport px. Scrolling never moves them.
    const geom = { left: window.innerWidth / 2 - 280, right: window.innerWidth / 2 + 280 };
    const card = document.querySelector<HTMLElement>("[data-links-card]");
    const measure = () => {
      if (!card) return;
      const r = card.getBoundingClientRect();
      geom.left = r.left;
      geom.right = r.right;
    };
    measure();

    const place = (i: number, t: number, W: number, H: number) => {
      const { side, x, y } = FIELD_NODES[i].anchor;
      const gutter = side < 0 ? geom.left : W - geom.right;
      const drift = Math.sin(t * 0.23 + i * 1.3) * gutter * 0.09;
      const px = side < 0 ? gutter * x + drift : W - gutter * x + drift;
      // Keep the orb and its glow clear of the card edge.
      const clear = Math.min(W, H) * 0.034 * 2.2;
      const cx = side < 0 ? Math.min(px, geom.left - clear) : Math.max(px, geom.right + clear);
      const cy = H * (y + Math.sin(t * 0.19 + i * 2.1) * 0.035 + Math.cos(t * 0.11 + i * 0.7) * 0.02);
      return { x: cx, y: cy };
    };

    let engine: FieldEngine;
    try {
      engine = new FieldEngine(canvas, {
        nodes: FIELD_NODES,
        place,
        palette: palette(),
        // The vision page's pace, 20% under the original export.
        tempo: 0.8,
        onFrame: (nodes, dt, radius, width) => {
          // A vortex never spills out of the narrower margin.
          const gutter = Math.min(geom.left, width - geom.right);
          layerRef.current?.update(nodes, dt, radius, Math.min(vortexUnit(width), gutter * 0.4));
        },
      });
    } catch {
      return;
    }
    engineRef.current = engine;

    const onResize = () => {
      measure();
      engine.resize();
      if (reduced) engine.renderStatic();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);
    if (card) ro.observe(card);

    const onScheme = () => {
      engine.setPalette(palette());
      if (reduced) engine.drawOnce();
    };
    darkQuery.addEventListener("change", onScheme);

    if (reduced) engine.renderStatic();
    else engine.start();

    return () => {
      darkQuery.removeEventListener("change", onScheme);
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className={s.field} data-links-field="">
      <canvas ref={canvasRef} className={s.canvas} aria-hidden="true" />
      <NodeVortexLayer
        ref={layerRef}
        groups={groups}
        labels={labels}
        reduced={env.reduced}
        coarse={env.coarse}
        onHover={(i) => {
          const engine = engineRef.current;
          if (!engine) return;
          engine.setHover(i);
          if (env.reduced) engine.drawOnce();
        }}
      />
    </div>
  );
}
