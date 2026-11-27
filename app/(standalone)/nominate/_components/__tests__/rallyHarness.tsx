import React from "react";
import { render } from "@testing-library/react";
import { rallyCopyFor } from "@/lib/nominate/pledgeLogic";
import type { Payoff } from "@/lib/nominate/logic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { PublishStepData, StepDataProvider } from "../islands/StepData";
import { RallyActions, RallyControls, RallyCopy, RallyMessage, RallySharePrimary, RallyTones, type RallyData } from "../islands/RallyControls";
import { RallyAmountChoice, RallyCatalysts, RallyDeck, RallyPlatforms } from "../islands/RallyParts";

/*
 * RALLY'S CONTROLS OVER PUBLISHED DATA, for the step's suites. The step's frame is a server
 * component (`frames/RallyFrame.tsx`); here its client parts are laid out the same way, in one
 * `StepDataProvider`, and the data is published at once (as the facts hole does).
 * Each suite mocks `next/navigation` and `useCatalystResearch` (`rallyMocks.ts`).
 */

type Money = { amountCents: number; organizationName: string | null; organizationLogoUrl?: string | null };

/** A suite's input: the pair (any test fixture shape), then whatever the case sets. */
export type RallyInput = Partial<Omit<RallyData, "copy" | "pledge" | "standingPledge" | "speaker" | "show" | "payoff">> & {
  speaker: unknown;
  show: unknown;
  payoff: unknown;
  pledge?: Money | null;
  standingPledge?: Money | null;
};

const money = (m: Money | null) => (m ? { amountCents: m.amountCents, organizationName: m.organizationName, organizationLogoUrl: m.organizationLogoUrl ?? null } : null);

/** Rally's data as the server builds it (`frames/rallyData.tsx`): the copy from `rallyCopyFor`, the same gate. */
export function rallyTestData({ speaker, show, payoff, pledge = null, standingPledge = null, boost = null, variant = "after-vote", ...rest }: RallyInput): RallyData {
  return {
    speaker: speaker as LiveSpeaker,
    show: show as LiveShow,
    payoff: payoff as Payoff,
    variant,
    copy: rallyCopyFor(variant, pledge, boost),
    pledge: money(pledge),
    standingPledge: money(standingPledge),
    boost,
    backerName: null,
    backerImageUrl: null,
    voterNumber: null,
    initialCardId: null,
    inviteCode: null,
    catalysts: [],
    addCatalyst: null,
    customCards: [],
    comment: null,
    deferLabel: "Share later",
    backHref: "/nominate/comment",
    doneHref: "/nominate/done",
    ...rest,
  };
}

/** The step as `RallyFrame` lays it out, its data published. */
export function renderRally(input: RallyInput) {
  return render(
    <StepDataProvider>
      <PublishStepData data={rallyTestData(input)} />
      <RallyControls>
        <h2>
          <RallyCopy field="title" signedOut="" followsViewer={false} bone="" />
        </h2>
        <p>
          <RallyCopy field="lead" signedOut="" followsViewer={false} bone="" />
        </p>
        <RallyDeck />
        <section aria-labelledby="rally-customize-title">
          <div>
            <h3 id="rally-customize-title">Customize your message</h3>
          </div>
          <RallyMessage />
          <RallyTones />
          <RallyAmountChoice />
          <RallyCatalysts />
        </section>
        <div>
          <RallySharePrimary />
        </div>
        <RallyPlatforms />
        <RallyActions />
      </RallyControls>
    </StepDataProvider>,
  );
}
