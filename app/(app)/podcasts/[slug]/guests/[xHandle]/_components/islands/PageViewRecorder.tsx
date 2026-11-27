"use client";

import { useEffect } from "react";
import { recordPageView } from "../../_lib/actions";

/** Counts this page load once (the page's Views stat), from the browser, as the retired page did. Renders nothing. */
export function PageViewRecorder({ podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string }) {
  useEffect(() => {
    recordPageView({ podcastId, nomineeProfileId }).catch((error) => console.error("[page-views] record failed", error));
  }, [podcastId, nomineeProfileId]);
  return null;
}
