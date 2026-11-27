"use client";

import { ExternalLink } from "lucide-react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { cn } from "@/utils/utils";
import s from "../nominate.module.css";
import { PENDING } from "../pulses";
import { useStepData } from "./StepData";

/** What Done's frame controls need from the step's model (`doneData`, `frames/DoneFrame.tsx`). */
export type DoneData = {
  /** Out of the flow, carrying its `?auth=` (`exitHref`). */
  dashboardHref: string;
  /** The nomination's page, out of the flow; null for a pair with no page (a web pick). */
  newsHref: string | null;
};

const NEWS = "See news on your nomination";
const DASHBOARD = "Go to your dashboard";

/** Done's exits, under the deck: in the frame, pulsing until the step publishes their hrefs. */
export function DoneExits() {
  const data = useStepData<DoneData>();
  if (!data) {
    return (
      <div className={s.deckExitRow}>
        <span className={cn(s.btnGhostLink, PENDING)} aria-disabled="true">
          {NEWS}
          <ExternalLink size={14} aria-hidden="true" />
        </span>
        <span className={cn(s.btnGhostLink, PENDING)} aria-disabled="true">
          {DASHBOARD}
        </span>
      </div>
    );
  }
  return (
    <div className={s.deckExitRow}>
      {data.newsHref ? (
        // A new tab gets no sessionStorage, so the sign-up rides the URL (`exitHref`).
        <a className={s.btnGhostLink} href={data.newsHref} target="_blank" rel="noreferrer">
          {NEWS}
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : (
        // No page to link to: the link's box stays, so the dashboard link does not move.
        <span className={cn(s.btnGhostLink, "invisible")} aria-hidden="true">
          {NEWS}
          <ExternalLink size={14} aria-hidden="true" />
        </span>
      )}
      <SiteLink className={s.btnGhostLink} href={data.dashboardHref}>
        {DASHBOARD}
      </SiteLink>
    </div>
  );
}
