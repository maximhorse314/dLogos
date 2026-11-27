"use client";

import { useState } from "react";
import type { ActivityTab } from "@/lib/landing/signalLogic";
import { SignalFeedView, type SignalFeedData } from "../SignalFeedView";

/**
 * The activity feed, live: a tab choice re-filters the rows of `SignalFeedView`. Loaded late by
 * `LazySignalFeed` (`lazy.tsx`); until then the server's "All" tab is on screen.
 */
export function SignalFeed(props: SignalFeedData) {
  const [tab, setTab] = useState<ActivityTab>("all");
  return <SignalFeedView {...props} tab={tab} onTab={setTab} />;
}
