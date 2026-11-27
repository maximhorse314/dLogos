"use client";

import { Heart } from "lucide-react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";

/**
 * The one speaker hero's gold "Donate to Campaign" CTA (`KOLProfileView`'s
 * hardcoded Lily Tang Williams experiment). Anedot's hosted form can't be
 * iframed, so it opens in a new tab; the capture fires with the click. Mounted
 * only on that speaker's page, so no other visitor downloads it.
 */
export function DonateToCampaign({ href, xHandle }: { href: string; xHandle: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        captureEvent(ANALYTICS_EVENTS.profile.donateToCampaign, { x_handle: xHandle, source: "profile_header" });
        window.open(href, "_blank", "noopener,noreferrer");
      }}
      className="group relative inline-flex h-12 items-center justify-center gap-2 overflow-hidden rounded-lg px-6 bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 font-author text-[15px] font-semibold text-dld-black ring-1 ring-dld-gold3/60 ring-offset-0 shadow-[0_4px_18px_-4px_rgba(255,204,95,0.55)] transition-all duration-200 hover:shadow-[0_6px_24px_-4px_rgba(255,204,95,0.75)] active:scale-[0.98] md:!h-9"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -translate-x-full skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/55 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
      />
      <span className="relative z-10 flex items-center gap-2">
        <Heart className="h-4 w-4" fill="currentColor" />
        Donate to Campaign
      </span>
    </button>
  );
}
