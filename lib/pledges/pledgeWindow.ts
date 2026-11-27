import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";
import { PLEDGE_CONTACT_EMAIL, PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS } from "@/lib/pledging/copy";
import { formatConsentDate } from "@/lib/pledging/shared";

/**
 * THE PLEDGE'S OWN WINDOW, AS A SURFACE READS IT (P5-R7, the S23 fix).
 *
 * `lib/pledging/server.ts` used to synthesize a missing `expires_at` as `now + 90 days`,
 * recomputed per request, so a null column became a live guess that every surface then rendered
 * believing it came from the row. The mapper now reports `string | null`, which makes "we do not
 * know this pledge's deadline" a state a surface has to answer rather than a case it cannot see.
 *
 * TWO RULES, and they are why this is a module and not an inline ternary:
 *
 *  1. A NULL COLUMN CANNOT PRODUCE A RENDERED DATE. `formatPledgeExpiry` returns null, and every
 *     caller has to branch. `formatConsentDate` still takes a non-null string, deliberately: it
 *     composes the hashed consent preimage, and widening it to accept null would put "Invalid
 *     Date" inside a legal artifact rather than failing at the type level.
 *  2. THE THRESHOLD IS THE EMAIL'S OWN. The "closing" notice fires at
 *     `PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS[0]`, which is the day the first renewal reminder is
 *     sent, so the banner and the email cannot claim different things about the same window. A
 *     hand-picked number here is how a page says "closing soon" a week before anything is sent.
 *
 * WHAT REPLACED THE TWO AGE BANNERS, and the reason is the ANCHOR rather than reachability (F9).
 * `PledgesDashboard` computed `showDay60` / `showDay170` from `daysSince(created_at)`, which is the
 * wrong column: `expires_at` is the date the consent names and the only one a renewal moves, so age
 * and deadline come apart the moment a pledge is renewed. The two landmarks are also 180-day
 * landmarks on a 90-day window, so on a pledge that is never renewed day 170 cannot be reached —
 * but a RENEWED pledge does reach it, at `(confirmed, active)`, and then the red "almost up" banner
 * fires for a pledge whose window was just extended. Wrong in both directions from one wrong
 * anchor. Both notices read `expires_at` now.
 */

/** The states a live pledge's window can be in, from the row alone plus a clock. */
export type PledgeWindowNotice =
  /**
   * S23 made visible. The row carries no deadline, so nothing on the page may state one. This is
   * the state the old synthesis hid behind a plausible date.
   */
  | { kind: "unassigned" }
  /** Inside the first reminder's lead time. States the date, never a countdown. */
  | { kind: "closing"; expiresAt: string }
  /**
   * THE DATE HAS PASSED WHILE THE COLUMNS STILL SAY ACTIVE (F7).
   *
   * This used to report `closing` — future tense, "this pledge closes on <a date already gone> " —
   * which put it in direct disagreement with `resolveRenewalPanelState` on the same screen: that
   * resolver treats a passed date as `window_closed` and offers reactivation, so one panel said the
   * window was about to shut while the other said it already had.
   *
   * The panel's semantics win, and its reasoning carries: P4's expiry sweeper is a DISPLAY
   * RECONCILER on a schedule, not the authority, so a row can sit at `(confirmed, active)` past its
   * own deadline until the sweep runs. Describing such a pledge as live is what the renew route
   * refuses at its own window guard.
   */
  | { kind: "closed"; expiresAt: string }
  /** Live, with time left. Carries no date and no arithmetic, so nothing here can go stale. */
  | { kind: "waiting" };

/**
 * The lead time on the "closing" notice, taken from the reminder schedule rather than chosen.
 * `PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS` is descending (furthest first), so index 0 is the earliest
 * warning a fan receives by email.
 */
export const PLEDGE_WINDOW_CLOSING_LEAD_DAYS = PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS[0];

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The row's date, or null. Never a derived one.
 *
 * The one-line body is the point: it is the single place a pledge's expiry becomes a string, so
 * "did this date come from the row" is answerable by grep rather than by reading every surface.
 */
export function formatPledgeExpiry(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null;
  return formatConsentDate(expiresAt);
}

/**
 * What the page says when the column is null.
 *
 * It states the consequence (we cannot tell you the deadline) and a way out, rather than printing
 * "unknown" beside a money figure. Naming the contact address is what makes this a state a fan can
 * act on instead of a gap they have to interpret.
 */
export const PLEDGE_WINDOW_UNASSIGNED_SENTENCE =
  "No closing date is recorded for this pledge, so we cannot tell you when it would be charged. " +
  `Nothing has been charged. Contact ${PLEDGE_CONTACT_EMAIL} and we will sort it out.`;

/**
 * Copy for the dated notices. Each names the date and none counts down to it.
 *
 * `closed` is PAST TENSE and says nothing was charged, because a fan reading it needs the money answer
 * before the mechanics. It deliberately does not offer reactivation: `PledgeRenewalPanel` owns that,
 * with the window arithmetic and the terms, and two surfaces offering one act is how they come to
 * disagree about whether it is available.
 */
export const PLEDGE_WINDOW_COPY = {
  closing: (expiresAtLabel: string) =>
    `This pledge closes on ${expiresAtLabel}. If the episode is not published by then, nothing is charged.`,
  closed: (expiresAtLabel: string) =>
    `This pledge closed on ${expiresAtLabel} without the episode being published, and nothing was charged.`,
  waiting: () => "Still waiting on the episode. You can revoke this pledge until it is published.",
} as const;

/**
 * The notice for a LIVE conditional pledge, or null when the window is not the live question.
 *
 * Gated on `(confirmed, active)` rather than on a display status: a staged, charged, revoked or
 * lapsed pledge has a settled outcome, and a banner about its deadline would be answering a
 * question the fan has stopped asking. `PledgeRenewalPanel` owns those states.
 */
export function resolvePledgeWindowNotice(
  pledge: {
    status: PledgeStatus;
    conditional_status: ConditionalPledgeStatus;
    expires_at: string | null;
  },
  now: string
): PledgeWindowNotice | null {
  if (pledge.status !== "confirmed" || pledge.conditional_status !== "active") return null;

  if (!pledge.expires_at) return { kind: "unassigned" };

  const expiresAtMs = new Date(pledge.expires_at).getTime();
  if (Number.isNaN(expiresAtMs)) return { kind: "unassigned" };

  const nowMs = new Date(now).getTime();

  /*
   * F7. A PASSED DEADLINE IS CLOSED, NOT CLOSING, and the order of these two branches is the whole
   * fix: `closing` used to swallow this case and say "this pledge closes on" a date already gone,
   * while `resolveRenewalPanelState` on the same screen called it `window_closed`. The sweeper is a
   * display reconciler on a schedule, so `(confirmed, active)` past its own date is a real row.
   */
  if (expiresAtMs <= nowMs) return { kind: "closed", expiresAt: pledge.expires_at };

  const closesWithinLead = expiresAtMs - nowMs <= PLEDGE_WINDOW_CLOSING_LEAD_DAYS * DAY_MS;

  return closesWithinLead
    ? { kind: "closing", expiresAt: pledge.expires_at }
    : { kind: "waiting" };
}

/** The sentence for a notice, so the banner cannot compose one the tests do not police. */
export function explainPledgeWindowNotice(notice: PledgeWindowNotice): string {
  switch (notice.kind) {
    case "unassigned":
      return PLEDGE_WINDOW_UNASSIGNED_SENTENCE;
    case "closing":
      return PLEDGE_WINDOW_COPY.closing(formatConsentDate(notice.expiresAt));
    case "closed":
      return PLEDGE_WINDOW_COPY.closed(formatConsentDate(notice.expiresAt));
    case "waiting":
      return PLEDGE_WINDOW_COPY.waiting();
  }
}
