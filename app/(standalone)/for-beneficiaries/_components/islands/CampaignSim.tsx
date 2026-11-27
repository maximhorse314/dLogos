"use client";

import { useRef, useState, type ReactNode } from "react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { CampaignView, FIRST_CAMPAIGN } from "../CampaignView";

/**
 * `CampaignView`, playable: the reader's picks drive the card. Loaded late by `LazyCampaignSim`
 * (`lazy.tsx`); until then the server's first state is on screen.
 */
export function CampaignSim({ cta }: { cta: ReactNode }) {
  const [state, setState] = useState(FIRST_CAMPAIGN);
  const tried = useRef(false);

  return (
    <CampaignView
      state={state}
      cta={cta}
      onChange={(control, next) => {
        setState(next);
        // The first touch of any control is one "tried the campaign" event, with the control it was.
        if (tried.current) return;
        tried.current = true;
        captureEvent(ANALYTICS_EVENTS.forBeneficiaries.campaignTried, { control });
      }}
    />
  );
}
