import type { Ref } from "react";
import { PITCHES, PITCH_PROOF, type Pitch } from "../_lib/content";
import { formatWhole } from "../../_audience/format";
import s from "./guests.module.css";

export type PitchKey = Pitch["key"];

/**
 * The pitch, before and after: a cold email next to the same email with a nomination behind it.
 * One state of it, as markup: the server renders the cold pitch (in the HTML, no JavaScript) and
 * `islands/PitchToggle.tsx` renders this same view as it turns. Both emails are always laid out,
 * so the turn never changes the page's height. The email and its counts are an example, and the
 * page says so.
 */
export function PitchView({ pitch, onPick, mailRef }: { pitch: PitchKey; onPick?: (key: PitchKey) => void; mailRef?: Ref<HTMLDivElement> }) {
  return (
    <div className={s.pitchSide}>
      <div className={s.pitchTabs} role="group" aria-label="Compare the two pitches">
        {PITCHES.map((p) => (
          <button key={p.key} type="button" className={s.pitchTab} aria-pressed={p.key === pitch} onClick={onPick && (() => onPick(p.key))}>
            {p.label}
          </button>
        ))}
      </div>
      <div ref={mailRef} className={s.mail} data-pitch={pitch}>
        {/* Both pitches share one cell, so the card is as tall as the longer one in either state
            and turning it never moves the page. Only the picked one is visible (and readable). */}
        <div className={s.mailStack}>
          {PITCHES.map((p) => (
            <div key={p.key} className={s.mailLayer} data-active={p.key === pitch ? "" : undefined} aria-hidden={p.key !== pitch}>
              <div className={s.mailHead}>
                <span>
                  To: <b>booking@theshow.fm</b>
                </span>
                <span>
                  Subject: <b>{p.subject}</b>
                </span>
              </div>
              <div className={s.mailBody}>
                <span>{p.body}</span>
                {p.key === "nominated" && (
                  <div className={s.proof}>
                    <span className={s.proofLabel}>dlogos.xyz · nomination</span>
                    <div className={s.proofStats}>
                      <span className={s.proofStat}>
                        <span className={`${s.proofFigure} ${s.proofVotes}`}>{formatWhole(PITCH_PROOF.votes)}</span>
                        <span className={s.proofUnit}>votes</span>
                      </span>
                      <span className={s.proofStat}>
                        <span className={`${s.proofFigure} ${s.proofQuestions}`}>{formatWhole(PITCH_PROOF.questions)}</span>
                        <span className={s.proofUnit}>questions</span>
                      </span>
                    </div>
                    <span className={s.proofAsk}>Top ask: “{PITCH_PROOF.topAsk}”</span>
                  </div>
                )}
                <span className={s.mailSign}>{p.sign}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className={s.pitchNote}>An example pitch with example counts. The host decides who comes on.</p>
    </div>
  );
}
