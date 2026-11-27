import { SNAPSHOT_AT } from "./data";
import type { Poll, PollKind, PollOption } from "./types";

/** Open polls this many days from closing count as "Closing soon". */
export const CLOSING_SOON_DAYS = 3;

export const POLL_TABS = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "closing", label: "Closing soon" },
  { key: "decided", label: "Decided" },
] as const;

export type PollTabKey = (typeof POLL_TABS)[number]["key"];

const DAY_MS = 86_400_000;
const utcDate = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();

export function daysLeft(poll: Poll): number {
  return Math.max(0, Math.round((utcDate(poll.closesAt) - utcDate(SNAPSHOT_AT)) / DAY_MS));
}

export function closesLine(poll: Poll): string {
  const d = daysLeft(poll);
  if (d === 0) return "Closes today";
  if (d === 1) return "Closes tomorrow";
  return `Closes in ${d} days`;
}

/* Locale pinned so SSR and client render the same date. */
export function closedLine(poll: Poll): string {
  const label = new Date(`${poll.closesAt}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return `Closed ${label}`;
}

export function filterPolls(polls: Poll[], tab: PollTabKey): Poll[] {
  switch (tab) {
    case "live":
      return polls.filter((p) => !p.resolved);
    case "closing":
      return polls.filter((p) => !p.resolved && daysLeft(p) <= CLOSING_SOON_DAYS);
    case "decided":
      return polls.filter((p) => p.resolved);
    default:
      return polls;
  }
}

export function tallyLine(polls: Poll[]): string {
  const open = polls.filter((p) => !p.resolved).length;
  return `${open} open · ${polls.length - open} decided`;
}

/* ── Search + narrowing ─────────────────────────────────────────────── */

export const POLL_KINDS: Array<{ key: PollKind; label: string }> = [
  { key: "guest", label: "Next guest" },
  { key: "format", label: "Format" },
  { key: "cause", label: "Cause" },
];

/** Distinct askers, in data order, for the show filter. */
export function askerOptions(polls: Poll[]): string[] {
  return Array.from(new Set(polls.map((p) => p.by)));
}

export function matchesQuery(poll: Poll, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [poll.question, poll.stake, poll.by, poll.outcome ?? "", ...poll.options.map((o) => o.label)]
    .join(" ")
    .toLowerCase()
    .includes(q);
}

export interface PollFilters {
  tab: PollTabKey;
  query: string;
  show: string | null;
  kind: PollKind | null;
}

export function applyFilters(polls: Poll[], f: PollFilters): Poll[] {
  return filterPolls(polls, f.tab)
    .filter((p) => (f.show ? p.by === f.show : true))
    .filter((p) => (f.kind ? p.kind === f.kind : true))
    .filter((p) => matchesQuery(p, f.query));
}

/** Shown while search or a filter narrows the grid, as filter feedback. */
export function resultLine(shown: number, total: number): string {
  return `${shown} of ${total} polls`;
}

export function leadIndex(options: PollOption[]): number {
  return options.reduce((lead, o, i) => (o.pct > options[lead].pct ? i : lead), 0);
}

/** The count shown on the card: the stored total, plus this session's vote. */
export function displayVotes(poll: Poll, hasVoted: boolean): number {
  return poll.votes + (hasVoted ? 1 : 0);
}

export const formatVotes = (n: number) => n.toLocaleString("en-US");
