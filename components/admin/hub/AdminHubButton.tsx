// components/admin/hub/AdminHubButton.tsx
"use client";
import React from "react";
import { LayoutGrid } from "lucide-react";
import { HUB_COPY } from "./copy";

interface Props { onClick: () => void; className?: string }

/**
 * The hub's control in a page nav (spec §2.1). Same 28px row height as the icon
 * buttons beside it, so hydration does not move the nav (the guest page fought an
 * 8px jump here before).
 *
 * THE LABEL IS HIDDEN BELOW `sm`. Every nav this sits in gives its section tabs
 * the only flexible track and pins the action cluster `shrink-0`, so a ~105px
 * labelled button at 390px is taken straight out of the tabs' scroller — on the
 * guest page, where the cluster is already five controls deep, that reads as the
 * section nav having lost its tabs. The `aria-label` is on the button itself, so
 * icon-only costs the name nothing.
 *
 * Phase 4 mounts it on the three live pages through `AdminHubMount`, beside the
 * pencil rather than instead of it: the pencil still OWNS every tool modal and the
 * hub's Tools section drives it. What this did replace is the "Custom share
 * templates N / 9" trigger, whose rows are the Share section's uploads.
 */
export function AdminHubButton({ onClick, className = "" }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white transition-colors ${className}`}
      aria-label={HUB_COPY.title}
      data-admin-hub-button
    >
      <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
      <span className="hidden sm:inline">{HUB_COPY.title}</span>
    </button>
  );
}
