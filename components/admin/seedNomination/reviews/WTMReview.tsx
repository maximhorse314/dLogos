// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

// components/admin/seedNomination/reviews/WTMReview.tsx

"use client";

import React from "react";
import { Textarea } from "@/components/ui/textarea";

export interface WTMReviewProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}

export function WTMReview({ value, onChange, disabled }: WTMReviewProps) {
  return (
    <div className="space-y-2">
      <Textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder="Why this guest on this podcast matters now..."
        className="min-h-[180px] text-sm"
      />
      <p className="text-xs text-muted-foreground">
        4–5 sentences. Edited content saves to <code>podcast_nomination_metadata.why_this_matters</code>.
      </p>
    </div>
  );
}