// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

// components/admin/seedNomination/reviews/CatalystsReview.tsx

"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";

export type CatalystRow = {
  name: string;
  descriptor: string;
  social_url: string;
};

export interface CatalystsReviewProps {
  items: CatalystRow[];
  onChange: (next: CatalystRow[]) => void;
  disabled?: boolean;
}

export function CatalystsReview({ items, onChange, disabled }: CatalystsReviewProps) {
  return (
    <RowListEditor
      items={items}
      onChange={onChange}
      disabled={disabled}
      emptyMessage="No catalysts."
      onAddRow={() => ({ name: "", descriptor: "", social_url: "" })}
      addLabel="Add catalyst"
      renderRow={(row, _idx, onItemChange) => (
        <div className="space-y-1.5">
          <Input
            value={row.name}
            onChange={(e) => onItemChange({ ...row, name: e.target.value })}
            disabled={disabled}
            placeholder="Name"
            className="h-7 text-sm font-medium"
          />
          <Input
            value={row.descriptor}
            onChange={(e) => onItemChange({ ...row, descriptor: e.target.value })}
            disabled={disabled}
            placeholder="Descriptor (e.g. 'AI researcher at OpenAI')"
            className="h-7 text-xs"
          />
          <Input
            value={row.social_url}
            onChange={(e) => onItemChange({ ...row, social_url: e.target.value })}
            disabled={disabled}
            placeholder="Social URL (X / LinkedIn / etc.)"
            className="h-7 text-xs font-mono"
          />
        </div>
      )}
    />
  );
}