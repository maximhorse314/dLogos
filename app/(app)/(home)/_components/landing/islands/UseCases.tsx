"use client";

import { useState } from "react";
import { PORTRAIT_ROTATE_MS, TABS, type UseCaseTab } from "@/lib/landing/useCaseLogic";
import { UseCasesView, type UseCasesData } from "../UseCasesView";
import { useRotator } from "./motionHooks";

/**
 * "Who it's for", live: the tab choice and the 1.5 s portrait rotation over `UseCasesView`.
 * Loaded late by `LazyUseCases` (`lazy.tsx`); until then the server's first state is on screen.
 */
export function UseCases(props: UseCasesData) {
  const [tab, setTab] = useState<UseCaseTab>(TABS[0]);
  // The island mounts in place of the server markup: keep the panel's reveal if it already played.
  const [revealed] = useState(() => document.getElementById("usecase-panel")?.parentElement?.classList.contains(props.revealClass) ?? false);
  const rotation = useRotator(props.portraits[tab].length, PORTRAIT_ROTATE_MS);
  return <UseCasesView {...props} tab={tab} rotation={rotation} revealed={revealed} onTab={setTab} />;
}
