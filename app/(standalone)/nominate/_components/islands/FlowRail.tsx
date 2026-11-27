"use client";

import { Suspense, use, useContext } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { exitHref, flowHref, parseFlowUrl, railKey, railModel, restartHref, routeStepOf, type FlowUrlState, type RouteStep } from "../../_lib/state";
import { TopBarSkeleton } from "../skeletons";
import { TopBar } from "../TopBar";
import { RailSlots } from "./flowRailSlots";

export { FlowRailProvider, PublishFlowRail } from "./flowRailSlots";

/**
 * THE FLOW'S RAIL, IN THE LAYOUT: mounted once for every step, its state read from the URL
 * (`usePathname` + `useSearchParams`) through the pure functions in `_lib/state.ts`.
 *
 * What the URL cannot say is which entry the pair can honour (`resolveEntry` over the pair's
 * rows and the server's pledge offer). The step page resolves it anyway, so it publishes it
 * (`PublishFlowRail`) under the URL's `railKey` (the asked entry and the pair). Every step of one
 * flow shares that key, so after the first step the rail redraws at once on each step change; a
 * new key (another pair in the picker) mounts a new boundary, which shows the skeleton until its
 * step publishes (the picker publishes its own picks' facts in the browser). The slots are
 * `flowRailSlots.tsx`. Docs: docs/routes/nominate.md.
 */

/** The rail slot: a boundary per rail key, so a new pair shows the skeleton, never a held page. */
export function FlowRail() {
  const pathname = usePathname();
  const params = useSearchParams();
  const step = pathname ? routeStepOf(pathname) : null;
  if (!step) return <TopBarSkeleton />;
  const urlState = parseFlowUrl(new URLSearchParams(params?.toString()), step);
  const key = railKey(urlState);
  return (
    <Suspense key={key} fallback={<TopBarSkeleton />}>
      <Rail railKey={key} step={step} urlState={urlState} />
    </Suspense>
  );
}

function Rail({ railKey: key, step, urlState }: { railKey: string; step: RouteStep; urlState: FlowUrlState }) {
  const slots = useContext(RailSlots);
  if (!slots) return <TopBarSkeleton />;
  const facts = use(slots(key).promise);
  if (!facts) return <TopBarSkeleton />;
  const state: FlowUrlState = { ...urlState, guest: facts.guest, web: facts.web, podcast: facts.podcast };
  const { rail, locked, entryRailIndex, reachedIndex } = railModel(facts.entry, state, step);
  return (
    <TopBar
      rail={rail}
      step={step}
      reachedIndex={reachedIndex}
      entryRailIndex={entryRailIndex}
      stepHref={(target) => flowHref({ ...state, step: target as FlowUrlState["step"], door: false })}
      resetHref={locked ? null : restartHref(state)}
      closeHref={state.back ? exitHref(state, state.back) : null}
    />
  );
}
