/**
 * Pure logic for the signal band. No React, no DOM, no data imports beyond the
 * snapshot's types, so every rule below is unit-testable without rendering.
 */
import type { ActivityKind, ActivityRow } from "./signalData";

export type ActivityTab = "all" | ActivityKind;

export const ACTIVITY_TABS: { key: ActivityTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "vote", label: "Votes" },
  { key: "question", label: "Questions" },
  { key: "topic", label: "Topics" },
  { key: "pledge", label: "Pledges" },
];

/** A tab may call itself live only if its freshest row is this recent. */
export const LIVE_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * All keeps the payload's own order, which the loader has DIVERSIFIED — a
 * feed sorted purely by recency renders as one fan voting over and over (prod,
 * 2026-08-11: 8 rows, 2 distinct fans).
 *
 * A single-kind tab re-sorts by recency, because that order is the diversified
 * one and inside one kind a shuffled column of relative ages ("3h ago" above
 * "2mo ago" above "5h ago") reads as broken rather than as varied.
 */
export function rowsForTab(rows: ActivityRow[], tab: ActivityTab): ActivityRow[] {
  if (tab === "all") return rows;
  return rows
    .filter((r) => r.kind === tab)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/**
 * Relative age against the SNAPSHOT, never the wall clock.
 *
 * MOVED to lib/nomination/activityTypes.ts — the card ticker renders the same
 * ages on six surfaces now, and two copies of this rule would eventually
 * disagree about what "1mo" means. Re-exported so this band's callers and their
 * tests keep their import path.
 */
export { relativeAge } from "@/lib/nomination/activityTypes";

/**
 * Whether a tab has earned the LIVE pill. homepage-v7 wears one over rows
 * weeks old, which reads as astroturf; here the pill is derived, so a tab
 * whose newest row is months old simply does not get one. Votes qualify
 * today, questions and topics do not — that difference is the honest signal.
 */
export function isTabLive(rows: ActivityRow[], tab: ActivityTab, snapshotAt: string): boolean {
  const scoped = rowsForTab(rows, tab);
  if (scoped.length === 0) return false;
  const newest = scoped.reduce((a, r) => (r.createdAt > a ? r.createdAt : a), scoped[0]!.createdAt);
  const delta = Date.parse(snapshotAt) - Date.parse(newest);
  return Number.isFinite(delta) && delta >= 0 && delta <= LIVE_WINDOW_MS;
}

/**
 * The verb chip. Present tense, one word, matching the app's own vocabulary,
 * except topic rows, which read as a noun ("Topic") to match the chip the
 * nominate flow itself uses for the same kind of row (QA-18).
 */
export function verbFor(kind: ActivityKind): string {
  if (kind === "vote") return "Voted";
  if (kind === "question") return "Asked";
  if (kind === "pledge") return "Pledged";
  return "Topic";
}

/** Code-point safe (an emoji or astral first letter must not become "?"). */
export function initialsOfName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = Array.from(parts[0]!)[0] ?? "";
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1]!)[0] ?? "" : "";
  return (first + last).toUpperCase();
}
