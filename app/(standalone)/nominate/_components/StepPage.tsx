import { cache, Suspense } from "react";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { loadSignatureById } from "../_lib/data";
import { queryOf, resolveFlow, type SearchParams } from "../_lib/flow";
import { flowHref, parseFlowUrl, railKey, type RailFacts as RailFactsData, type RouteStep } from "../_lib/state";
import { BuiltPicker, TeaserOffers } from "./VoteStep";
import { PickerAnswer, pickerSlots } from "./PickerHoles";
import { hasWholePair, type PairModel } from "./Steps";
import { PairChip, PairChipPulse } from "./PairChip";
import { PickerSkeleton } from "./skeletons";
import { PublishFlowRail } from "./islands/FlowRail";
import { GoToStep } from "./islands/GoToStep";
import { PublishStepData, StepDataProvider } from "./islands/StepData";

export type StepRouteProps = { searchParams: Promise<SearchParams> };

/*
 * THE FLOW'S STEP PAGES. Every step is a static shell: the picker built at deploy (`PickerPage`), and
 * each card step's frame with its data holes (`FramedStepPage`). Beside each, `RailFacts` publishes
 * the resolved entry to the layout's rail (`FlowRail`) once `resolveFlow` answers. The viewer's own
 * parts load in the browser, hint-gated (`ViewerSwap` + `loadNominateViewerPart`), each the
 * smallest piece that differs. Docs: docs/routes/nominate.md.
 */

function PublishRail({ step, route }: { step: RouteStep; route: StepRouteProps }) {
  return (
    // A side effect with no output: the rail's facts, as soon as the model resolves.
    <Suspense>
      <RailFacts step={step} route={route} />
    </Suspense>
  );
}

/*
 * CARD STEPS: A STATIC FRAME WITH DATA HOLES (docs/routes/nominate.md, "Card steps: a static
 * frame"; how to convert a step: the pattern notes). The step's page renders its frame (wrapper,
 * card, static copy, tab and button rows, inputs) inside `FramedStepPage`, so the frame is in the
 * static shell, built at deploy. Only what names or counts data is a hole (`Hole`, its fallback a
 * pulse in the element's own place, `pulses.tsx`); the client controls get the model's plain data
 * from `publish` (`useStepData`, `islands/StepData.tsx`) and wait, pending, until then.
 */
export type CardStep = Exclude<RouteStep, "vote">;

export function FramedStepPage<T>({
  step,
  route,
  publish,
  children,
}: {
  step: CardStep;
  route: StepRouteProps;
  /** The plain, serializable data the frame's client controls need (`useStepData<T>()`), from the step's model. */
  publish?: (model: PairModel) => T | Promise<T>;
  /** The frame: static markup, client controls and `Hole`s. */
  children: React.ReactNode;
}) {
  return (
    <>
      <PublishRail step={step} route={route} />
      <StepDataProvider>
        {/* A side effect with no output: sends a URL that belongs on another step there, else publishes the step's data. */}
        <Suspense>
          <StepFacts step={step} route={route} publish={publish} />
        </Suspense>
        {children}
      </StepDataProvider>
    </>
  );
}

/** The step's model for a hole: the URL's pair, or null when the URL belongs on another step (`StepFacts` sends it there). Deduped per request (`resolveFlow` is `cache()`d). */
export async function pairModelOf(step: CardStep, route: StepRouteProps): Promise<PairModel | null> {
  const resolution = await resolve(step, route);
  return resolution.kind === "ok" && hasWholePair(resolution.model) ? resolution.model : null;
}

/** The fan's `?sig=` signature on the pair, read once per request however many holes ask. */
export const stepOwnSignature = cache(async (model: PairModel) => (model.state.sig ? loadSignatureById(model.state.sig, model.show, model.speaker) : null));

async function StepFacts<T>({ step, route, publish }: { step: CardStep; route: StepRouteProps; publish?: (model: PairModel) => T | Promise<T> }) {
  const resolution = await resolve(step, route);
  if (resolution.kind === "redirect") return <GoToStep href={resolution.href} />;
  const { model } = resolution;
  if (!hasWholePair(model)) return <GoToStep href={flowHref({ ...model.state, step: "vote", door: false })} />;
  return publish ? <PublishStepData data={await publish(model)} /> : null;
}

/**
 * One data hole in a step's frame: `pulse` (the element's own pulse, `pulses.tsx`) until the
 * model resolves, then `render(model)`. On a URL that belongs on another step it keeps the pulse
 * while `StepFacts` sends the fan on.
 */
export function Hole({
  step,
  route,
  pulse,
  render,
}: {
  step: CardStep;
  route: StepRouteProps;
  pulse: React.ReactNode;
  render: (model: PairModel) => React.ReactNode | Promise<React.ReactNode>;
}) {
  return (
    <Suspense fallback={pulse}>
      <HoleBody step={step} route={route} pulse={pulse} render={render} />
    </Suspense>
  );
}

async function HoleBody({ step, route, pulse, render }: { step: CardStep; route: StepRouteProps; pulse: React.ReactNode; render: (model: PairModel) => React.ReactNode | Promise<React.ReactNode> }) {
  const model = await pairModelOf(step, route);
  return model ? await render(model) : pulse;
}

/** The pair chip every card step shows, as a hole: its faces and line pulse until the pair is known. */
export function StepPairChip({ step, route }: { step: CardStep; route: StepRouteProps }) {
  return <Hole step={step} route={route} pulse={<PairChipPulse />} render={(model) => <PairChip speaker={model.speaker} show={model.show} />} />;
}

/**
 * STEP ONE, THE PICKER: built at deploy with nothing picked (`BuiltPicker`, the landing hero's
 * too), always on screen and served whole from the CDN; `PickerStage` applies the URL's picks,
 * tabs and searches in the browser over it, with no server render of the picker. Per request:
 * the rail's facts; for a URL whose state belongs on another step (a legacy `?step=`, a locked
 * entry), the hand-off there; and for a URL naming a pair, the pair itself (its sockets' marks and
 * its voter line, `PickerHoles.tsx`), streamed into the built picker's slots with the page.
 * Docs: docs/routes/nominate.md, pillar 2.
 */
export function PickerPage({ route }: { route: StepRouteProps }) {
  return (
    <>
      <PublishRail step="vote" route={route} />
      {/* Takes no space: sends a URL that belongs on another step there. */}
      <Suspense>
        <PickerRedirect route={route} />
      </Suspense>
      <PickerAnswer route={route} />
      {/* Takes no space: the teaser's pledge offers, per request (the picker is built at deploy). */}
      <Suspense>
        <TeaserOffers live />
      </Suspense>
      <Suspense fallback={<PickerSkeleton />}>
        <div {...skeletonTarget("nominate-step")}>
          <BuiltPicker slots={pickerSlots(route)} />
        </div>
      </Suspense>
    </>
  );
}

/**
 * The picker's URL, when it belongs on another step: that step, by `router.replace` (as `StepBody`'s).
 * A failed model sends nowhere: the picker is already on screen.
 */
async function PickerRedirect({ route }: { route: StepRouteProps }) {
  const resolution = await resolve("vote", route).catch(() => null);
  return resolution?.kind === "redirect" ? <GoToStep href={resolution.href} /> : null;
}

/**
 * A URL whose state belongs on another step is sent there by the browser (`router.replace`), not
 * by `redirect()` in the hole: a redirect thrown in a streamed hole during a soft navigation
 * stayed in the router's cache for that route, so the next visit to it bounced too (measured).
 */
async function resolve(step: RouteStep, route: StepRouteProps) {
  return resolveFlow(step, await queryOf(route.searchParams));
}

/**
 * The layout's rail is drawn from the URL plus what only the model knows: the entry the pair can
 * honour. It is always published (the rail waits on it, on the server too), as null if the model
 * failed: the rail then keeps its skeleton and the step's own boundary shows the error.
 */
async function RailFacts({ step, route }: { step: RouteStep; route: StepRouteProps }) {
  const query = await queryOf(route.searchParams);
  const key = railKey(parseFlowUrl(new URLSearchParams(query), step));
  let facts: RailFactsData | null = null;
  try {
    const resolution = await resolveFlow(step, query);
    facts = resolution.kind === "ok" ? resolution.model.railFacts : resolution.railFacts;
  } catch {
    facts = null;
  }
  return <PublishFlowRail railKey={key} facts={facts} />;
}
