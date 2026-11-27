/**
 * "Grassroots calls for dialogue" needs to show the SIX ways a fan can push a
 * conversation, and that all of them land in the same place. So the graphic is
 * the nomination page itself: one framed plate, six cells inside it. The frame
 * carries the claim ("on one page"), the cells carry the enumeration.
 *
 * Deliberately not another ring: the orbit card two along already owns radial,
 * and the card to the left already owns "scattered sources converge". This one
 * is the toolkit.
 *
 * Verbs only, per Ankit 2026-08-04: the cells used to carry a sub-line each
 * (real counts for four, mechanism copy for boost/pledge), and six labels of
 * small print made the plate read as a form. The enumeration IS the message;
 * the counts already live on the cards and pages around this section.
 */
import { Check, HandCoins, HelpCircle, ListPlus, MessageSquare, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { useReveal } from "./hooks";

interface ActionCell {
  icon: typeof Check;
  verb: string;
}

const ACTIONS: ActionCell[] = [
  { icon: Check, verb: "Vote" },
  { icon: MessageSquare, verb: "Shape the convo" },
  { icon: ListPlus, verb: "Suggest a topic" },
  { icon: HelpCircle, verb: "Ask a question" },
  { icon: Zap, verb: "Boost" },
  { icon: HandCoins, verb: "Pledge" },
];

const CYCLE_MS = 1700;

export function ActionsDemo() {
  const [ref, inView] = useReveal<HTMLDivElement>();
  const [lit, setLit] = useState(-1);

  // A single travelling highlight, not a sequence: any of the six, any time.
  // Reduced motion leaves every cell at rest, which is the honest still frame.
  useEffect(() => {
    if (!inView) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setLit(0);
    const id = window.setInterval(
      () => setLit((n) => (n + 1) % ACTIONS.length),
      CYCLE_MS
    );
    return () => window.clearInterval(id);
  }, [inView]);

  return (
    <div ref={ref} className={s.actionsPlate}>
      <div className={s.actionsHead}>
        <span className={s.actionsEyebrow}>One nomination page</span>
        <span className={s.actionsPair}>Michael Saylor × The Joe Rogan Experience</span>
      </div>

      <ul className={s.actionsGrid}>
        {ACTIONS.map((action, i) => (
          <li
            key={action.verb}
            className={`${s.actionCell} ${lit === i ? s.actionCellLit : ""} ${
              inView ? s.actionCellIn : ""
            }`}
            style={{ transitionDelay: `${i * 0.07}s` }}
          >
            <span className={s.actionIcon} aria-hidden="true">
              <action.icon size={16} />
            </span>
            <span className={s.actionVerb}>{action.verb}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
