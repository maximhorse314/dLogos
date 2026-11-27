"use client";

import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from "react";

/**
 * THE STEP'S DATA, HANDED TO ITS FRAME'S CLIENT CONTROLS (the `RailFacts` → `PublishFlowRail`
 * pattern, per step). A card step's frame is static (built at deploy); its controls (the primary
 * button, links whose href follows the URL) render in it with no data and wait. The step's facts
 * hole (`FramedStepPage`, `StepPage.tsx`) publishes the plain data they need once the model
 * resolves; `useStepData` reads it: `null` until then (also in the static HTML and on hydration,
 * so nothing mismatches), the data after. One provider per step page, so a step Next keeps
 * mounted while hidden keeps its own. Docs: docs/routes/nominate.md, "Card steps: a static frame".
 */

type Store = { value: unknown; subscribe: (listener: () => void) => () => void; publish: (value: unknown) => void };

function createStore(): Store {
  const listeners = new Set<() => void>();
  const store: Store = {
    value: null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish: (value) => {
      store.value = value;
      listeners.forEach((l) => l());
    },
  };
  return store;
}

const StepDataContext = createContext<Store | null>(null);

export function StepDataProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(createStore);
  return <StepDataContext.Provider value={store}>{children}</StepDataContext.Provider>;
}

/** Rendered by the step's facts hole: publishes `data` (plain, serializable), renders nothing. */
export function PublishStepData<T>({ data }: { data: T }) {
  const store = useContext(StepDataContext);
  useLayoutEffect(() => store?.publish(data), [store, data]);
  return null;
}

const NO_STORE: Store = createStore();

/** The step's published data, `null` until the facts hole publishes it. `T` is the step's own data type (the one its page publishes). */
export function useStepData<T>(): T | null {
  const store = useContext(StepDataContext) ?? NO_STORE;
  return useSyncExternalStore(store.subscribe, () => store.value as T | null, () => null);
}
