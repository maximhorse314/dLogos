"use client";

import { createContext, useContext, useState, type ReactPromise } from "react";
import type { RailFacts } from "../../_lib/state";

/**
 * The rail's facts, per rail key (`FlowRail`, in the layout): what a step publishes and the rail
 * waits on. Its own module so a publisher (the picker, also hosted on the landing) carries none
 * of the rail's code.
 */

/** Null when the step's model failed: the rail keeps its skeleton. */
export type Facts = RailFacts | null;

type Slot = { promise: ReactPromise<Facts>; resolve: (facts: Facts) => void };

/** One slot per rail key, per mount of the flow (on the server: per request). */
function slotStore() {
  const slots = new Map<string, Slot>();
  return (key: string): Slot => {
    let slot = slots.get(key);
    if (!slot) {
      let settle!: (facts: Facts) => void;
      const promise = new Promise<Facts>((r) => (settle = r));
      let settled = false;
      slot = {
        promise: promise as ReactPromise<Facts>,
        // Marked fulfilled at once (React's own thenable fields), so a later `use()` reads it
        // without suspending. React marks a promise it waits on "pending"; that is not settled.
        resolve: (facts) => {
          if (settled) return;
          settled = true;
          Object.assign(promise, { status: "fulfilled", value: facts });
          settle(facts);
        },
      };
      slots.set(key, slot);
    }
    return slot;
  };
}

export const RailSlots = createContext<ReturnType<typeof slotStore> | null>(null);

export function FlowRailProvider({ children }: { children: React.ReactNode }) {
  const [slots] = useState(slotStore);
  return <RailSlots.Provider value={slots}>{children}</RailSlots.Provider>;
}

/**
 * Rendered by a step once its model is resolved (on the server), or by the picker once it knows a
 * pick's facts (in the browser). Settling the slot during render is idempotent and lets the server
 * stream the rail with the step (and hydration find it settled). Outside the flow (the landing
 * hero) there is no rail: nothing to settle.
 */
export function PublishFlowRail({ railKey: key, facts }: { railKey: string; facts: Facts }) {
  useContext(RailSlots)?.(key).resolve(facts);
  return null;
}
