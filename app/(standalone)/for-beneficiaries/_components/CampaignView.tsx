import type { ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { CAMPAIGN_ASKS, CAMPAIGN_VOICES, COPY } from "../_lib/content";
import { CASE_LINE_ORDER, RALLY, campaignResult, caseLineKey } from "../_lib/campaign";
import { formatWhole, letterInitials } from "../../_audience/format";
import s from "./beneficiaries.module.css";

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** What the reader has set: the example nomination, how many people they reach, the voices in. */
export interface CampaignState {
  askKey: string;
  reached: number;
  voiceKeys: string[];
}

export const FIRST_CAMPAIGN: CampaignState = { askKey: CAMPAIGN_ASKS[0].key, reached: RALLY.initial, voiceKeys: [] };

/**
 * "Campaign to be named the beneficiary", played out: pick an example nomination, set how many
 * people you can reach, call in voices, and the nomination card on the right shows the votes your
 * campaign adds and how strong the case has become. An example end to end, labelled so on both
 * panels; the arithmetic is `_lib/campaign.ts`.
 *
 * One state of it, as markup: the server renders `FIRST_CAMPAIGN` (in the HTML, no JavaScript)
 * and `islands/CampaignSim.tsx` renders this same view as the reader plays. Without `onChange`
 * the controls are read-only. Native radios, a range input and checkboxes carry the controls, so
 * the keyboard and screen readers get the semantics for free. The card keeps one height whatever
 * is picked: every voice holds its row, dim until it is in.
 */
export function CampaignView({
  state,
  onChange,
  cta,
}: {
  state: CampaignState;
  onChange?: (control: "ask" | "rally" | "voice", next: CampaignState) => void;
  cta: ReactNode;
}) {
  const copy = COPY.campaign;
  const { askKey, reached, voiceKeys } = state;
  const ask = CAMPAIGN_ASKS.find((a) => a.key === askKey) ?? CAMPAIGN_ASKS[0];
  const voices = CAMPAIGN_VOICES.filter((v) => voiceKeys.includes(v.key));
  const result = campaignResult(ask.votes, reached, voices);
  const readOnly = !onChange;

  return (
    <div className={s.sim}>
      <div className={`${s.panel} ${s.simControls}`}>
        <fieldset className={s.simGroup}>
          <legend className={s.simLegend}>
            <span>{copy.pickLabel}</span>
            <span className={s.simHint}>{copy.pickHint}</span>
          </legend>
          <div className={s.askList}>
            {CAMPAIGN_ASKS.map((option) => (
              <label key={option.key} className={s.askOption}>
                <input
                  type="radio"
                  name="campaign-ask"
                  className={s.srOnly}
                  checked={option.key === askKey}
                  readOnly={readOnly}
                  onChange={onChange && (() => onChange("ask", { ...state, askKey: option.key }))}
                />
                <span className={s.askPair} aria-hidden="true">
                  <span className={s.ring} style={{ "--size": "34px" } as Vars}>
                    <span className={s.markInner}>{letterInitials(option.guest)}</span>
                  </span>
                  <span className={s.plate} style={{ "--size": "34px" } as Vars}>
                    <span className={s.markInner}>{letterInitials(option.show)}</span>
                  </span>
                </span>
                <span className={s.askOptionText}>
                  <span className={s.askTitle}>
                    {option.guest} on {option.show}
                  </span>
                  <span className={s.askTopic}>{option.topic}</span>
                </span>
                <span className={s.askVotes}>{formatWhole(option.votes)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={s.simGroup}>
          <label className={s.simLegend} htmlFor="campaign-reach">
            <span>{copy.rallyLabel}</span>
            <span className={s.simValue}>{copy.reached(formatWhole(reached))}</span>
          </label>
          <input
            id="campaign-reach"
            type="range"
            className={s.range}
            min={RALLY.min}
            max={RALLY.max}
            step={RALLY.step}
            value={reached}
            aria-valuetext={copy.reached(formatWhole(reached))}
            style={{ "--fill": `${(reached / RALLY.max) * 100}%` } as Vars}
            readOnly={readOnly}
            onChange={onChange && ((event) => onChange("rally", { ...state, reached: Number(event.target.value) }))}
          />
          <p className={s.simHelp}>
            {copy.rallyHelp} <span className={s.simAssume}>{copy.rallyAssumption}</span>
          </p>
        </div>

        <fieldset className={s.simGroup}>
          <legend className={s.simLegend}>
            <span>{copy.voicesLabel}</span>
            <span className={s.simHint}>{copy.voicesHint}</span>
          </legend>
          <div className={s.voiceGrid}>
            {CAMPAIGN_VOICES.map((voice) => {
              const on = voiceKeys.includes(voice.key);
              return (
                <label key={voice.key} className={s.voiceOption}>
                  <input
                    type="checkbox"
                    className={s.srOnly}
                    checked={on}
                    readOnly={readOnly}
                    onChange={onChange && (() => onChange("voice", { ...state, voiceKeys: on ? voiceKeys.filter((k) => k !== voice.key) : [...voiceKeys, voice.key] }))}
                  />
                  <span className={s.voiceTop}>
                    <span className={s.voiceNote}>{voice.note}</span>
                    <span className={s.voiceMark} aria-hidden="true">
                      {on ? <Check size={14} strokeWidth={2.25} /> : <Plus size={14} strokeWidth={2} />}
                    </span>
                  </span>
                  <span className={s.voiceLabel}>{voice.label}</span>
                  <span className={s.voiceHow}>{voice.how}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>

      <div className={s.simSide}>
        <div className={`${s.panel} ${s.resultCard}`} data-ready={result.ready ? "" : undefined}>
          <div className={s.resultHead}>
            <span>{copy.resultLabel}</span>
            <span className={s.exampleChip}>{copy.example}</span>
          </div>
          <div className={s.resultBody}>
            <div className={s.resultTop}>
              <span className={s.pair} aria-hidden="true">
                <span className={s.ring} style={{ "--size": "52px" } as Vars}>
                  <span className={s.markInner}>{letterInitials(ask.guest)}</span>
                </span>
                <BlinkerArrow size="md" />
                <span className={s.plate} style={{ "--size": "52px" } as Vars}>
                  <span className={s.markInner}>{letterInitials(ask.show)}</span>
                </span>
              </span>
              <span className={s.resultTitle}>{copy.getOn(ask.guest, ask.show)}</span>
            </div>

            <div className={s.resultStats}>
              <span className={s.stat}>
                <span className={s.statFigure}>{formatWhole(result.votes)}</span>
                <span className={s.statLabel}>{copy.votesLabel}</span>
              </span>
              <span className={s.stat}>
                <span className={`${s.statFigure} ${s.statAdded}`}>+{formatWhole(result.added)}</span>
                <span className={s.statLabel}>{copy.addedLabel}</span>
              </span>
            </div>

            <div className={s.strength}>
              <div className={s.strengthHead}>
                <span>{copy.strengthLabel}</span>
                <span className={s.strengthPct}>{result.pct}%</span>
              </div>
              <span className={s.strengthTrack}>
                <span className={s.strengthFill} style={{ "--pct": `${result.pct}%` } as Vars} />
              </span>
              <span className={s.strengthLines}>
                {CASE_LINE_ORDER.map((key) => {
                  const active = key === caseLineKey(result.pct);
                  return (
                    <span key={key} className={s.strengthLine} data-active={active ? "" : undefined} aria-hidden={!active}>
                      {copy.lines[key]}
                    </span>
                  );
                })}
              </span>
            </div>

            <div className={s.seat}>
              <span className={s.seatMark} aria-hidden="true">
                {result.ready ? <Check size={18} strokeWidth={2.25} /> : <span>?</span>}
              </span>
              <span className={s.seatText}>
                <span className={s.seatLabel}>{copy.seatLabel}</span>
                <span className={s.seatStates}>
                  <span className={s.seatState} data-active={result.ready ? undefined : ""} aria-hidden={result.ready}>
                    <span className={s.seatTitle}>{copy.seatOpen}</span>
                    <span className={s.seatSub}>{copy.seatOpenSub}</span>
                  </span>
                  <span className={s.seatState} data-active={result.ready ? "" : undefined} aria-hidden={!result.ready}>
                    <span className={s.seatTitle}>{copy.seatReady}</span>
                    <span className={s.seatSub}>{copy.seatReadySub}</span>
                  </span>
                </span>
              </span>
            </div>

            <ul className={s.voiceLines}>
              {CAMPAIGN_VOICES.map((voice) => {
                const on = voiceKeys.includes(voice.key);
                return (
                  <li key={voice.key} className={s.voiceLine} data-on={on ? "" : undefined}>
                    <span className={s.voiceLineMark} aria-hidden="true">
                      {on ? <Check size={12} strokeWidth={2.5} /> : <Plus size={12} strokeWidth={2} />}
                    </span>
                    {on ? voice.chip : voice.label}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <p className={s.simNote}>{copy.note}</p>
        {cta}
        {/* One short line for screen readers as the card changes, rather than the whole card. */}
        <p className={s.srOnly} aria-live="polite">
          {`${formatWhole(result.votes)} ${copy.votesLabel}, ${copy.strengthLabel.toLowerCase()} ${result.pct}%.`}
        </p>
      </div>
    </div>
  );
}
