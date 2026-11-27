// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

// components/admin/seedNomination/reviews/UpdatesReview.tsx

"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";

export type UpdateRow = {
  title: string;
  content: string;
};

export interface UpdatesReviewProps {
  items: UpdateRow[];
  onChange: (next: UpdateRow[]) => void;
  disabled?: boolean;
}

export function UpdatesReview({ items, onChange, disabled }: UpdatesReviewProps) {
  return (
    <RowListEditor
      items={items}
      onChange={onChange}
      disabled={disabled}
      emptyMessage="No updates."
      onAddRow={() => ({ title: "", content: "" })}
      addLabel="Add update"
      renderRow={(row, _idx, onItemChange) => (
        <div className="space-y-1.5">
          <Input
            value={row.title}
            onChange={(e) => onItemChange({ ...row, title: e.target.value })}
            disabled={disabled}
            placeholder="Update title (optional)"
            className="h-7 text-sm font-medium"
          />
          <Textarea
            value={row.content}
            onChange={(e) => onItemChange({ ...row, content: e.target.value })}
            disabled={disabled}
            placeholder="Update content..."
            className="min-h-[80px] text-xs"
          />
        </div>
      )}
    />
  );
}