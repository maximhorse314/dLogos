"use client";

import React from "react";
import { LayoutGrid, Table2 } from "lucide-react";

export type ListView = "cards" | "table";

interface ViewToggleProps {
  value: ListView;
  onChange: (v: ListView) => void;
  /** data-attribute prefix: name="guest" renders data-guest-view on each option. */
  name: string;
}

/**
 * The Cards/Table segmented control, one source. Guests, Topics and Episodes
 * each carried their own inline copy of this markup; three copies is how the
 * pair drifts. It always sits as the RIGHTMOST element of the header's action
 * row, under the stats rail.
 *
 * Inner radius is 8px against the 12px outer + 4px padding: concentric, so
 * the selected pill's corners follow the frame's.
 */
export function ViewToggle({ value, onChange, name }: ViewToggleProps) {
  return (
    <div className="flex gap-1 rounded-lg border border-gray-200 p-1 dark:border-white/10">
      {(
        [
          { id: "cards", label: "Cards", Icon: LayoutGrid },
          { id: "table", label: "Table", Icon: Table2 },
        ] as const
      ).map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          {...{ [`data-${name}-view`]: id }}
          onClick={() => onChange(id)}
          className={`flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-sm font-medium transition-colors ${
            value === id ? "bg-dld-violet text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          <Icon className="h-3.5 w-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}
