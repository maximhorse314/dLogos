// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

// components/admin/seedNomination/reviews/EmbeddedMediaReview.tsx

"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";

export type EmbeddedMediaRow = {
  url: string;
  description: string;
  platform?: "x" | "youtube";
};

export interface EmbeddedMediaReviewProps {
  items: EmbeddedMediaRow[];
  onChange: (next: EmbeddedMediaRow[]) => void;
  disabled?: boolean;
}

export function EmbeddedMediaReview({ items, onChange, disabled }: EmbeddedMediaReviewProps) {
  return (
    <RowListEditor
      items={items}
      onChange={onChange}
      disabled={disabled}
      emptyMessage="No media."
      onAddRow={(): EmbeddedMediaRow => ({ url: "", description: "" })}
      addLabel="Add media"
      showOrderControls
      renderRow={(row, _idx, onItemChange) => (
        <div className="space-y-1.5">
          <Input
            value={row.url}
            onChange={(e) => onItemChange({ ...row, url: e.target.value })}
            disabled={disabled}
            placeholder="https://x.com/... or https://youtube.com/..."
            className="h-7 text-xs font-mono"
          />
          <Textarea
            value={row.description}
            onChange={(e) => onItemChange({ ...row, description: e.target.value })}
            disabled={disabled}
            placeholder="Why this is notable for the nomination..."
            className="min-h-[60px] text-xs"
          />
        </div>
      )}
    />
  );
}