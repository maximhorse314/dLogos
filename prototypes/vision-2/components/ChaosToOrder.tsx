import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import s from "./vision.module.css";
import { CHAOS, NAV } from "./copy";
import { CHAOS_FRAGMENTS, CHAOS_NOMINATION } from "./data";
import { CONVERGE_S, convergeFrame, scatterSlots } from "./chaosLogic";
import { Mark } from "./Marks";

/**
 * The demo Ankit asked for: every ask a feed is full of (real questions,
 * topics and comments from one prod nomination, plus faces and shows for
 * texture), scattered and drifting, until "Make sense of it" spirals them into
 * the centre and the structured nomination page they belong to fades in.
 *
 * Three phases: scattered (CSS drift), converging (one rAF loop writing
 * transforms, CONVERGE_S long), ordered (the page). Reduced motion skips the
 * spiral and swaps the states.
 */

type Phase = "scattered" | "converging" | "ordered";

export function ChaosToOrder() {
  const [phase, setPhase] = useState<Phase>("scattered");
  const stageRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<(HTMLDivElement | null)[]>([]);
  const slots = useMemo(() => scatterSlots(CHAOS_FRAGMENTS.length), []);
  const nom = CHAOS_NOMINATION;

  useEffect(() => {
    if (phase !== "converging") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setPhase("ordered");
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 1000 / CONVERGE_S);
      chipRefs.current.forEach((el, i) => {
        if (!el) return;
        const f = convergeFrame(slots[i], i, p);
        el.style.left = `${f.x * 100}%`;
        el.style.top = `${f.y * 100}%`;
        el.style.transform = `translate(-50%,-50%) rotate(${f.rot}deg) scale(${f.scale})`;
        el.style.opacity = String(f.opacity);
      });
      if (p < 1) raf = requestAnimationFrame(tick);
      else setPhase("ordered");
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, slots]);

  const reset = () => {
    chipRefs.current.forEach((el, i) => {
      if (!el) return;
      const slot = slots[i];
      el.style.left = `${slot.x * 100}%`;
      el.style.top = `${slot.y * 100}%`;
      el.style.transform = "";
      el.style.opacity = "";
    });
    setPhase("scattered");
  };

  return (
    <div className={s.chaos} data-phase={phase}>
      <div ref={stageRef} className={s.chaosStage}>
        {CHAOS_FRAGMENTS.map((f, i) => {
          const slot = slots[i];
          return (
            <div
              key={`${f.kind}-${i}`}
              ref={(el) => {
                chipRefs.current[i] = el;
              }}
              className={`${s.chaosChip} ${s[`chaos_${f.kind}`]}`}
              style={
                {
                  left: `${slot.x * 100}%`,
                  top: `${slot.y * 100}%`,
                  "--drift-dur": `${slot.driftDur}s`,
                  "--drift-delay": `${slot.driftDelay}s`,
                  "--tilt": `${slot.tilt}deg`,
                } as React.CSSProperties
              }
              aria-hidden="true"
            >
              {f.mark ? (
                <Mark mark={f.mark} size="44px" />
              ) : (
                <span className={s.chaosChipText}>{f.text}</span>
              )}
            </div>
          );
        })}
        {phase === "scattered" && (
          <button type="button" className={`${s.btnPrimary} ${s.chaosButton}`} onClick={() => setPhase("converging")}>
            {CHAOS.button}
          </button>
        )}
        {phase === "ordered" && (
          <div className={s.chaosCard}>
            <div className={s.chaosCardHead}>
              <Mark mark={{ kind: "speaker", name: nom.speaker.name, image: nom.speaker.image }} size="56px" alt={nom.speaker.name} />
              <BlinkerArrow size="md" tone="gold" />
              <Mark mark={{ kind: "show", name: nom.show.name, image: nom.show.image }} size="56px" alt={nom.show.name} />
              <div className={s.chaosCardTitle}>
                <h3 className={s.chaosCardName}>
                  {nom.speaker.name} on {nom.show.name}
                </h3>
                <span className={s.chaosCardMeta}>
                  {nom.votes.toLocaleString("en-US")} votes <span className={s.footSep} aria-hidden="true" /> {CHAOS.snapshot}
                </span>
              </div>
            </div>
            <div className={s.chaosCols}>
              <ChaosColumn label={CHAOS.columns.questions} rows={nom.questions.map((q) => ({ text: q.text, meta: `${q.votes} upvotes` }))} />
              <ChaosColumn label={CHAOS.columns.topics} rows={nom.topics.map((t) => ({ text: t.text, meta: `${t.votes} upvotes` }))} />
              <ChaosColumn label={CHAOS.columns.voices} rows={nom.voices.map((v) => ({ text: v.text, meta: v.name }))} />
            </div>
            <div className={s.chaosCardFoot}>
              <Link href={nom.href} className={s.btnGhost}>
                {NAV.explore}
              </Link>
              <button type="button" className={s.chaosReplay} onClick={reset}>
                {CHAOS.replay}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ChaosColumn({ label, rows }: { label: string; rows: { text: string; meta: string }[] }) {
  return (
    <div className={s.chaosCol}>
      <span className={s.chaosColLabel}>{label}</span>
      <ul className={s.chaosRows}>
        {rows.map((r, i) => (
          <li key={i} className={s.chaosRow} style={{ "--row-i": i } as React.CSSProperties}>
            <span className={s.chaosRowText}>{r.text}</span>
            <span className={s.chaosRowMeta}>{r.meta}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
