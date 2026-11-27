// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

// components/admin/seedNomination/reviews/SeedCommentsReview.tsx

"use client";

import React from "react";
import { Textarea } from "@/components/ui/textarea";
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";

export type SeedCommentRole =
  | "case_maker"
  | "question_poser"
  | "connector"
  | "friendly_disagreement";

export type SeedCommentRow = {
  role: SeedCommentRole;
  content: string;
};

const ROLE_OPTIONS: { value: SeedCommentRole; label: string }[] = [
  { value: "case_maker", label: "Case maker" },
  { value: "question_poser", label: "Question poser" },
  { value: "connector", label: "Connector" },
  { value: "friendly_disagreement", label: "Friendly disagreement" },
];

export interface SeedCommentsReviewProps {
  items: SeedCommentRow[];
  onChange: (next: SeedCommentRow[]) => void;
  disabled?: boolean;
}

export function SeedCommentsReview({ items, onChange, disabled }: SeedCommentsReviewProps) {
  return (
    <RowListEditor
      items={items}
      onChange={onChange}
      disabled={disabled}
      emptyMessage="No seed comments."
      onAddRow={(): SeedCommentRow => ({ role: "case_maker", content: "" })}
      addLabel="Add comment"
      renderRow={(row, _idx, onItemChange) => (
        <div className="space-y-1.5">
          <select
            value={row.role}
            onChange={(e) => onItemChange({ ...row, role: e.target.value as SeedCommentRole })}
            disabled={disabled}
            className="rounded border bg-background px-2 py-0.5 text-[11px] uppercase tracking-wide font-medium"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <Textarea
            value={row.content}
            onChange={(e) => onItemChange({ ...row, content: e.target.value })}
            disabled={disabled}
            placeholder="Comment text..."
            className="min-h-[70px] text-xs"
          />
        </div>
      )}
    />
  );
}