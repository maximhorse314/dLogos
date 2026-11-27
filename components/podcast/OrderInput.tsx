"use client";

import React, { useEffect, useState } from "react";

interface OrderInputProps {
  /** The persisted display-order value for this item. */
  value: number;
  /** Disable editing (e.g. while a reorder request is in flight). */
  disabled?: boolean;
  /** Called with the new, parsed order when the user commits a changed value. */
  onCommit: (next: number) => void;
}

/**
 * Inline, editable "#N" order box for embedded-media list rows.
 *
 * Replaces the old read-only `<Badge>#{order}</Badge>` so admins can retype a
 * row's order to jump it anywhere in the list (instead of clicking the up/down
 * chevrons many times) — see BLD-2171.
 *
 * The draft is held as a string so the box can be cleared and retyped freely;
 * the value is parsed and committed only on blur / Enter. An empty or invalid
 * draft reverts to the last persisted value rather than snapping to 0.
 */
export const OrderInput: React.FC<OrderInputProps> = ({
  value,
  disabled,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(String(value));

  // Keep the box in sync with the persisted value while idle (e.g. after a
  // revalidation or a sibling row's reorder shifts this row's order).
  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = parseInt(draft, 10);
    if (Number.isNaN(parsed) || parsed < 0) {
      setDraft(String(value)); // revert empty/invalid input
      return;
    }
    if (parsed !== value) {
      onCommit(parsed);
    } else {
      setDraft(String(parsed)); // normalise e.g. "007" -> "7"
    }
  };

  return (
    <span className="inline-flex items-center flex-shrink-0 h-6 rounded-md border border-input bg-background pl-1.5 pr-0.5 text-xs focus-within:ring-1 focus-within:ring-ring">
      <span className="text-muted-foreground select-none">#</span>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        aria-label="Display order"
        title="Edit order — lower numbers appear first"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setDraft(String(value));
            e.currentTarget.blur();
          }
        }}
        className="w-12 bg-transparent text-right tabular-nums outline-none disabled:opacity-50"
      />
    </span>
  );
};
