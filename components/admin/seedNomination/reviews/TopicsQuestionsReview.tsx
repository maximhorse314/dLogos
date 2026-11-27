// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

// components/admin/seedNomination/reviews/TopicsQuestionsReview.tsx

"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RowListEditor } from "@/components/admin/ui/shared/RowListEditor";

export type TopicQuestionRow = {
  type: "statement" | "question";
  title: string;
  description: string;
};

export interface TopicsQuestionsReviewProps {
  items: TopicQuestionRow[];
  onChange: (next: TopicQuestionRow[]) => void;
  disabled?: boolean;
}

export function TopicsQuestionsReview({ items, onChange, disabled }: TopicsQuestionsReviewProps) {
  return (
    <RowListEditor
      items={items}
      onChange={onChange}
      disabled={disabled}
      emptyMessage="No topics or questions."
      onAddRow={(): TopicQuestionRow => ({ type: "statement", title: "", description: "" })}
      addLabel="Add topic / question"
      renderRow={(row, _idx, onItemChange) => (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <select
              value={row.type}
              onChange={(e) => onItemChange({ ...row, type: e.target.value as "statement" | "question" })}
              disabled={disabled}
              className="rounded border bg-background px-2 py-0.5 text-[11px] uppercase tracking-wide font-medium"
            >
              <option value="statement">Topic</option>
              <option value="question">Question</option>
            </select>
            <Input
              value={row.title}
              onChange={(e) => onItemChange({ ...row, title: e.target.value })}
              disabled={disabled}
              placeholder={row.type === "question" ? "Question (must end with ?)" : "Topic title"}
              className="h-7 text-sm"
            />
          </div>
          <Textarea
            value={row.description}
            onChange={(e) => onItemChange({ ...row, description: e.target.value })}
            disabled={disabled}
            placeholder="Meta comment / context..."
            className="min-h-[60px] text-xs"
          />
        </div>
      )}
    />
  );
}