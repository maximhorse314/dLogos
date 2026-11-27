"use client";

import { useMemo, useRef, useState } from "react";
import { Zap } from "lucide-react";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { ViewerSwap } from "@/app/_shared/islands/viewer/ViewerSwap";
import { formatPledgeMoney, nextRadioIndex, parsePledgeAmountInput } from "@/lib/nominate/pledgeLogic";
import { BOOST_TAKEOVER_COPY as COPY, BOOST_TAKEOVER_LINES as LINES, boostAmountPresets, boostAmountState } from "@/lib/nominate/boostLogic";
import s from "../nominate.module.css";
import { pendingProps } from "../pulses";
import { PledgeIdentityBlock, PledgeNotice } from "./PledgeSteps";
import { useBoostForm } from "./BoostStepIsland";
import { loadNominateViewerPart } from "../../_lib/viewerActions";
import { flowHref } from "../../_lib/state";

/**
 * The boost step's frame controls, loaded lazily (`BoostStepIsland`'s `dynamic`, server-rendered
 * in the frame): the amount ladder and who is boosting. `PledgeSteps`' blue twin: same anatomy
 * (radiogroup of amounts, custom field, identity block), minus everything a boost does not have —
 * no beneficiary, no fee receipt, no cadence, no consent panel, no OTP screen. Each renders for
 * real before the step's data and stays disabled and pulsing until it is published.
 */

/** The amount radiogroup, the custom field, the bounds note and the reach estimate. */
export function BoostAmountLadder() {
  const { data, amountCents, setAmountCents } = useBoostForm();
  const ready = data !== null;
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");

  const presets = useMemo(() => boostAmountPresets(), []);
  const amount = boostAmountState(amountCents);

  const customIndex = presets.length;
  const optionCount = presets.length + 1;
  const optionRefs = useRef<Array<HTMLElement | null>>([]);
  const selectedIndex = customOpen ? customIndex : presets.findIndex((c) => c === amountCents);
  const rovingIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const selectOption = (index: number) => {
    if (index === customIndex) {
      setCustomOpen(true);
      setCustomValue("");
      setAmountCents(null);
    } else {
      setCustomOpen(false);
      setAmountCents(presets[index]);
    }
    optionRefs.current[index]?.focus();
  };

  return (
    <>
      <div
        className={s.pledgeTiles}
        role="radiogroup"
        aria-label="Boost amount"
        aria-busy={ready ? undefined : true}
        onKeyDown={(event) => {
          if (!ready) return;
          const next = nextRadioIndex(event.key, selectedIndex, optionCount);
          if (next === null) return;
          event.preventDefault();
          selectOption(next);
        }}
      >
        {presets.map((cents, index) => {
          const selected = !customOpen && amountCents === cents;
          return (
            <button
              key={cents}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={index === rovingIndex ? 0 : -1}
              ref={(node) => {
                optionRefs.current[index] = node;
              }}
              {...pendingProps(ready, selected ? `${s.pledgeTile} ${s.boostTileOn}` : s.pledgeTile)}
              onClick={() => selectOption(index)}
            >
              {formatPledgeMoney(cents)}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={customOpen}
          tabIndex={customIndex === rovingIndex ? 0 : -1}
          ref={(node) => {
            optionRefs.current[customIndex] = node;
          }}
          {...pendingProps(ready, customOpen ? `${s.pledgeCustomBtn} ${s.boostTileOn}` : s.pledgeCustomBtn)}
          onClick={() => selectOption(customIndex)}
        >
          {COPY.amountCustomLabel}
        </button>
      </div>

      {customOpen ? (
        <label className={s.pledgeCustomField}>
          <span className={s.pledgeCustomPrefix} aria-hidden="true">
            $
          </span>
          <span className={s.pledgeLive}>{COPY.amountCustomFieldLabel}</span>
          <input
            className={s.pledgeCustomInput}
            inputMode="decimal"
            autoFocus
            data-testid="boost-custom-amount"
            value={customValue}
            onChange={(event) => {
              setCustomValue(event.target.value);
              setAmountCents(parsePledgeAmountInput(event.target.value));
            }}
          />
        </label>
      ) : null}

      {amount.reason === "below-min" || amount.reason === "above-max" || amount.reason === "not-whole" ? (
        <p className={s.pledgeAmountNote} role="status">
          {COPY.amountBoundsLabel}
        </p>
      ) : null}

      {/*
       * What the money does, in one line each: the reach estimate (the shared
       * model the boost card has always used) and the charged-today fact. A
       * boost has no receipt to itemise — there is no fee and no split.
       */}
      {amount.valid ? (
        <p className={s.boostReach} data-testid="boost-reach">
          <Zap size={15} aria-hidden="true" fill="currentColor" />
          {LINES.reach(amount.reachPeople.toLocaleString("en-US"))}
        </p>
      ) : null}
    </>
  );
}

/** "Boosting as …" while the signed-in fan's part loads: the line's own box, pulsing. */
function KnownPulse() {
  return (
    <p className={s.pledgeIdentityKnown} aria-busy="true">
      <TextBone text="Boosting as Firstname Lastname (firstname.lastname@example.com)." />
    </p>
  );
}

/**
 * Who is boosting: the identity fields signed out; signed in, the viewer piece names the fan
 * instead (`ViewerSwap` over `loadNominateViewerPart("boost")`, hint-gated: a signed-in hint
 * shows `KnownPulse`, never the fields). Before the step's data the same split is drawn by
 * `html[data-auth=in]` CSS, the fields disabled and pulsing.
 */
export function BoostIdentity() {
  const { data, identity, setIdentity, setKnownViewer } = useBoostForm();
  const href = data ? flowHref(data.state) : null;
  const load = useMemo(
    () =>
      href === null
        ? null
        : async () => {
            try {
              const node = await loadNominateViewerPart("boost", href);
              // No answer keeps the fields (ViewerSwap's default): the form goes on signed out.
              if (!node) setKnownViewer(null);
              return node;
            } catch (error) {
              setKnownViewer(null);
              throw error;
            }
          },
    [href, setKnownViewer],
  );
  const fields = (pending: boolean) => (
    <PledgeIdentityBlock fields={identity} onFields={setIdentity} heading={COPY.identityHeading} emailNote={COPY.identityEmailNote} pending={pending} />
  );
  if (!load) {
    return (
      <>
        <div className="contents [html[data-auth=in]_&]:hidden">{fields(true)}</div>
        <div className="hidden [html[data-auth=in]_&]:contents">
          <KnownPulse />
        </div>
      </>
    );
  }
  return (
    <ViewerSwap load={load} pending={<KnownPulse />}>
      {fields(false)}
    </ViewerSwap>
  );
}

/** The vote write's refusal, above the forward row. */
export function BoostVoteError({ body }: { body: string }) {
  return <PledgeNotice body={body} tone="error" testId="boost-vote-error" />;
}
