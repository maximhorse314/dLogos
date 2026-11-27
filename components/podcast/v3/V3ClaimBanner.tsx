"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import type { Podcast } from "@/interfaces/podcast";
import { Button } from "@/components/ui/atoms/button/Button";
import { ClaimModal } from "@/components/podcasters-delphi/ClaimModal";
import { CLAIM_COPY } from "@/components/podcasters-delphi/data";

/**
 * "Is this your podcast?" band above the podcast page's section nav.
 *
 * Opens the ONE claim modal (components/podcasters-delphi/ClaimModal, the same
 * one /podcasters uses) mounted as `podcast_page`, so the page and the marketing
 * site cannot drift into two claim flows again. Wired 2026-03-11, commented out
 * 2026-03-25 with the old violet-gradient treatment, restored 2026-09-03 in the
 * delphi register on the page's own dld tokens.
 *
 * The band sits on the page's own paper, not a deeper wash: the CTA is the
 * navbar's secondary fill (btn2), which is invisible on the deeper paper tone.
 *
 * Dismissal is in-memory on purpose: every visitor sees this, not only hosts,
 * and a per-show persisted dismissal is a product call, not a default.
 */
export function V3ClaimBanner({ podcast }: { podcast: Podcast }) {
  const [dismissed, setDismissed] = useState(false);
  const [open, setOpen] = useState(false);

  if (dismissed) return null;

  return (
    <>
      <div className="border-b border-dld-rule/10 bg-white dark:bg-[#0e0b16]">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:gap-4 sm:px-6 lg:px-8">
          <div className="min-w-0 flex-1">
            <p className="font-author text-[15px] font-medium leading-tight text-dld-text">
              Is this your podcast?
            </p>
            <p className="mt-0.5 hidden text-[14px] leading-snug text-dld-textMute sm:block">
              {CLAIM_COPY.why}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="h-[42px] flex-shrink-0 rounded-xl px-[18px] text-[15px] font-medium"
            onClick={() => setOpen(true)}
          >
            Claim this page
          </Button>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setDismissed(true)}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-dld-textMute transition-colors hover:bg-dld-btn2 hover:text-dld-text"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {open && <ClaimModal podcast={podcast} mountedOn="podcast_page" onClose={() => setOpen(false)} />}
    </>
  );
}
