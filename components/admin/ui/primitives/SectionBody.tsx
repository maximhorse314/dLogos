"use client";
// components/admin/ui/primitives/SectionBody.tsx
//
// ONE section-body renderer shared by the Manage modal and the seed Review step.
// Both flows render the SAME review Component inside the SAME card shell
// (SectionCardReview); this primitive owns the body STATE around it — loading
// skeleton, error box, or ready content — so the two flows can't drift (an empty
// or still-generating section looks identical in both, instead of one showing a
// skeleton and the other a blank band).
//
// The "empty" state itself is owned by the review Component (e.g. RowListEditor's
// dashed empty card), so a ready-but-empty section shows that consistently too.

import React from "react";

export type SectionBodyPhase = "loading" | "error" | "ready";

/** Row skeleton shown while a section's data/draft is still loading or generating. */
export function SkeletonRows() {
  return (
    <div className="rounded-xl border bg-card overflow-hidden divide-y">
      {[0, 1, 2].map((i) => (
        <div key={i} className="px-5 py-4">
          <div className="h-4 w-1/3 rounded bg-muted animate-pulse mb-2" />
          <div className="h-3 w-3/4 rounded bg-muted animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function SectionBody({
  phase,
  errorMessage,
  header,
  children,
}: {
  phase: SectionBodyPhase;
  /** Shown (as an error box) when phase === "error". */
  errorMessage?: string | null;
  /** Optional node above the content (e.g. an editable subtitle heading). */
  header?: React.ReactNode;
  /** The ready content — the review Component, rendered only when phase === "ready". */
  children: React.ReactNode;
}) {
  return (
    <div className="bg-muted/30 p-6 space-y-4">
      {header}
      {phase === "loading" && <SkeletonRows />}
      {phase === "error" && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-5 py-4 text-xs text-destructive">
          {errorMessage || "Something went wrong."}
        </div>
      )}
      {phase === "ready" && children}
    </div>
  );
}
