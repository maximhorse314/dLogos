import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useReveal } from "@/prototypes/delphi-landing/components/hooks";
import s from "./vision.module.css";
import { FIELD_STEPS, type FieldStep as FieldStepCopy } from "./copy";
import { VORTEX_BY_NODE } from "./data";
import { FieldEngine } from "./fieldEngine";
import { FIELD_NODES, NODE_INDEX, cumulativeLegend } from "./fieldLogic";
import { NodeVortexLayer, type NodeVortexHandle } from "./NodeVortexLayer";
import { vortexUnit } from "./vortexLogic";

/**
 * The page's main experience: the five-node field pinned full-viewport for
 * six viewport heights while the hero and the five steps of copy scroll over
 * it, each step lighting the node it introduces. Each lit orb carries a
 * vortex (NodeVortexLayer) that spirals its people out on hover.
 *
 * Progress is read off the section's own rect inside the engine's frame,
 * never from a scroll listener, and the loop pauses whenever the section is
 * off screen.
 */
export function DialogueField({ hero }: { hero: ReactNode }) {
  const wrapRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<NodeVortexHandle>(null);
  const engineRef = useRef<FieldEngine | null>(null);
  // Media queries are read after mount (a prerendered page has no window).
  const [env, setEnv] = useState({ reduced: false, coarse: false });

  const groups = useMemo(() => FIELD_NODES.map((n) => VORTEX_BY_NODE[n.key]), []);
  const labels = useMemo(() => FIELD_NODES.map((n) => n.label), []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const sticky = stickyRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !sticky || !canvas) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(hover: none)").matches;
    setEnv({ reduced, coarse });

    let engine: FieldEngine;
    try {
      engine = new FieldEngine(canvas, {
        // 20% under the export's pace, per Ankit's review.
        tempo: 0.8,
        progress: () => {
          const r = wrap.getBoundingClientRect();
          const vh = window.innerHeight || 800;
          return -r.top / vh;
        },
        onFrame: (nodes, dt, radius, width) => {
          layerRef.current?.update(nodes, dt, radius, vortexUnit(width));
        },
      });
    } catch {
      return;
    }
    engineRef.current = engine;

    const ro = new ResizeObserver(() => {
      engine.resize();
      if (reduced) engine.renderStatic();
    });
    ro.observe(sticky);

    let io: IntersectionObserver | null = null;
    if (reduced) {
      engine.renderStatic();
    } else {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) engine.start();
          else engine.stop();
        },
        { threshold: 0 }
      );
      io.observe(wrap);
    }

    return () => {
      io?.disconnect();
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <section ref={wrapRef} className={s.field} aria-label="How a dLogos conversation forms">
      <div ref={stickyRef} className={s.fieldSticky}>
        <canvas ref={canvasRef} className={s.fieldCanvas} aria-hidden="true" />
        <div className={s.fieldVignette} aria-hidden="true" />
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
      <div className={s.fieldSteps}>
        <div className={s.fieldStep}>
          <div className={s.fieldStepInner}>{hero}</div>
        </div>
        {FIELD_STEPS.map((step, i) => (
          <FieldStep key={step.key} step={step} index={i} />
        ))}
      </div>
    </section>
  );
}

function FieldStep({ step, index }: { step: FieldStepCopy; index: number }) {
  const [ref, inView] = useReveal<HTMLDivElement>(0.25);
  const legend = cumulativeLegend(FIELD_STEPS, index);
  return (
    <div className={s.fieldStep}>
      <div className={s.fieldStepInner}>
        <div ref={ref} className={`${s.fieldCard} ${inView ? s.fieldCardIn : ""}`}>
          <div className={s.legend}>
            {legend.nodes.map((key) => {
              const c = FIELD_NODES[NODE_INDEX[key]].c;
              return (
                <span
                  key={key}
                  className={s.legendDot}
                  style={{ color: `rgb(${c[0]},${c[1]},${c[2]})` }}
                  aria-hidden="true"
                />
              );
            })}
            <span>{legend.label}</span>
          </div>
          <h2 className={s.stepTitle}>{step.title}</h2>
          <p className={s.stepBody}>{step.body}</p>
        </div>
      </div>
    </div>
  );
}
