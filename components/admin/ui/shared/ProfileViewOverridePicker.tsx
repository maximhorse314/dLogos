"use client";

import React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type ProfileViewOverrideValue = "speaker" | "fan" | null;

// Radix Select has no `null` value, so `null` (auto) gets a string sentinel on
// the wire and is translated back at the edges — the callers (Manage page's
// Page Layout card, the Admin Hub's Overview section) both deal in the real
// tri-state value, never this sentinel.
const AUTO = "auto" as const;

interface Props {
  value: ProfileViewOverrideValue;
  onChange: (value: ProfileViewOverrideValue) => void;
  disabled?: boolean;
}

/**
 * ONE control for "which view renders at this profile's URL" — shared by the
 * Manage page's speaker Page Layout card and the Admin Hub's Overview section,
 * so the choice reads and writes identically wherever an admin sets it. See
 * lib/profile/viewOverride.ts for how the value is resolved on the live page.
 */
export function ProfileViewOverridePicker({ value, onChange, disabled }: Props) {
  return (
    <Select
      value={value ?? AUTO}
      onValueChange={(next) => onChange(next === AUTO ? null : (next as "speaker" | "fan"))}
      disabled={disabled}
    >
      <SelectTrigger className="h-9 w-full sm:w-64 text-sm">
        <SelectValue />
      </SelectTrigger>
      {/* The Admin Hub's Dialog panel sits at z-index 101 (hub.module.css
          .panel) — above SelectContent's default z-50, so the opened dropdown
          rendered behind it and every click landed on the panel instead. The
          Manage page's own modal is z-50 on both, so it never showed this
          (DOM order breaks the tie there); this override is a no-op there and
          fixes the Hub. */}
      <SelectContent className="z-[130]">
        <SelectItem value={AUTO}>Auto (based on follower count)</SelectItem>
        <SelectItem value="speaker">Speaker page</SelectItem>
        <SelectItem value="fan">Fan page</SelectItem>
      </SelectContent>
    </Select>
  );
}
