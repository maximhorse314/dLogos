"use client";

import React from "react";
import NextLink from "next/link";
import { ArrowRight } from "lucide-react";
import { V3ResponsiveModal } from "@/components/v3";
import { PersonMark } from "@/components/explore-delphi/Marks";
import { imageUrlOr } from "@/lib/images/renderable";
import { PERSONA } from "./data";
import portal from "@/app/(app)/home/_components/dashboard/portalTokens.module.css";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import type { Campaign } from "./types";
import { formatCents } from "@/lib/pledging/shared";

export type StatKey =
  | "votes"
  | "comments"
  | "shares"
  | "questions"
  | "topics"
  | "boosts"
  | "pledges";

interface Row {
  id: string;
  guestName: string;
  guestImageUrl: string | null;
  primary: string;
  secondary: string;
  href: string;
  /** ISO timestamp of the action, when it is known. Omitted, never faked. */
  at?: string | null;
}

/**
 * The action's date, absolute and locale-pinned.
 *
 * Absolute rather than relative ("3 days ago") because this is a receipt: a
 * fan reading their own history wants the date they can check against
 * everything else. Pinned to en-US and UTC because the page is prerendered, so
 * a locale- or zone-derived string formatted during render is a hydration
 * mismatch (the class that shipped as React 418/425 on this very page).
 */
function actionDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(t));
}

/** "You voted" + the date when we have one, the bare verb when we do not. */
function withDate(verb: string, iso: string | null | undefined): string {
  const d = actionDate(iso);
  return d ? `${verb} ${d}` : verb;
}

/**
 * Every list derives from the same campaign rows the rail counted, so a stat
 * and its drill-down can never disagree.
 *
 * `questions` is the exception and is reachable only for the sample persona:
 * /api/v2/topics has no per-creator filter, so a real fan's question count is
 * unreadable and the masthead omits that cell entirely for them.
 */
function rowsFor(key: StatKey, campaigns: Campaign[]): Row[] {
  const campaignById = (id: string) => campaigns.find((c) => c.id === id);

  switch (key) {
    case "votes":
      return campaigns
        .filter((c) => c.steps.voted)
        .map((c) => ({
          id: c.id,
          guestName: c.guestName,
          guestImageUrl: c.guestImageUrl,
          primary: `${c.guestName} on ${c.podcastName}`,
          secondary: withDate("You voted", c.votedOn),
          href: c.href,
          at: c.votedOn,
        }));
    case "comments":
      return campaigns
        .filter((c) => c.steps.commented)
        .map((c) => ({
          id: c.id,
          guestName: c.guestName,
          guestImageUrl: c.guestImageUrl,
          // The activity feed records THAT a comment happened, not its text, so
          // a live row names the campaign rather than quoting words back.
          primary: c.myComment ? `"${c.myComment}"` : `${c.guestName} on ${c.podcastName}`,
          secondary: c.myComment
            ? `On ${c.guestName} on ${c.podcastName}`
            : withDate("You commented", c.stepDates?.commented),
          href: c.href,
          at: c.stepDates?.commented,
        }));
    case "shares":
      return campaigns
        .filter((c) => c.steps.shared)
        .map((c) => ({
          id: c.id,
          guestName: c.guestName,
          guestImageUrl: c.guestImageUrl,
          primary: `${c.guestName} on ${c.podcastName}`,
          secondary: c.sharedOn
            ? `Shared on ${c.sharedOn}`
            : withDate("You shared this", c.stepDates?.shared),
          href: c.href,
          at: c.stepDates?.shared,
        }));
    case "questions":
      return PERSONA.questions.map((q, i) => {
        const c = campaignById(q.campaignId);
        return {
          id: `q-${i}`,
          guestName: c?.guestName ?? "dLogos",
          guestImageUrl: c?.guestImageUrl ?? null,
          primary: `"${q.text}"`,
          secondary: c ? `For ${c.guestName} on ${c.podcastName}` : "",
          href: c?.href ?? "/explore",
        };
      });
    case "topics":
      return campaigns
        .filter((c) => c.steps.topic)
        .map((c) => ({
          id: c.id,
          guestName: c.guestName,
          guestImageUrl: c.guestImageUrl,
          primary: c.myTopic ? `"${c.myTopic}"` : `${c.guestName} on ${c.podcastName}`,
          secondary: c.myTopic
            ? `For ${c.guestName} on ${c.podcastName}`
            : withDate("You filed a topic", c.stepDates?.topic),
          href: c.href,
          at: c.stepDates?.topic,
        }));
    case "boosts":
      // The amount is deliberately not shown here. /api/v2/nomination-boosts/mine
      // returns it, but a boost can be split across several payments, so a single
      // figure per campaign would be a number the fan cannot reconcile against
      // their receipts. The nomination page's own boost panel is the record.
      return campaigns
        .filter((c) => c.steps.boosted)
        .map((c) => ({
          id: c.id,
          guestName: c.guestName,
          guestImageUrl: c.guestImageUrl,
          primary: `${c.guestName} on ${c.podcastName}`,
          secondary: withDate("You boosted this", c.stepDates?.boosted),
          href: c.href,
          at: c.stepDates?.boosted,
        }));
    case "pledges":
      /**
       * THE ONE PLACE A PLEDGE STATE MAY BE SHOWN (`spec:357`).
       *
       * The stat cell counts pledges that STAND, so it goes DOWN when a fan
       * revokes -- and a number that shrinks with no explanation is the thing the
       * ruling forbids. This list therefore shows every pledge the fan has on a
       * campaign here, LABELLED: a revoked one reads "Revoked", a lapsed one
       * "Expired". A fan can reconcile that against their own record; a shrinking
       * count they cannot.
       *
       * THE AMOUNT IS NAMED HERE (Ankit, 2026-08-13), reversing this list's own earlier
       * rule that it belonged only on /pledges. It is the fan's money and the fan is
       * asking: sending them to another page to learn what they pledged is withholding
       * their own figure. It rides WITH the state, from the same contract, so a row can
       * never pair one pledge's amount with another's label.
       *
       * STILL NO DATE-OF-CHARGE: charging is off, so no such date exists to name.
       */
      return campaigns
        .filter((c) => c.pledgeState !== undefined)
        .map((c) => ({
          id: c.id,
          guestName: c.guestName,
          guestImageUrl: c.guestImageUrl,
          primary: `${c.guestName} on ${c.podcastName}`,
          secondary: withDate(
            pledgeRowLabel(c.pledgeState, c.pledgeAmountCents),
            c.stepDates?.pledged
          ),
          href: c.href,
          at: c.stepDates?.pledged,
        }));
  }
}

/**
 * The pledge row's own sentence: the state a fan can reconcile, carrying the amount.
 *
 * The amount is APPENDED to the state rather than replacing it, because the two answer
 * different questions — "$10" without "Expired" reads as money still standing. A pledge
 * whose amount did not resolve keeps its state alone rather than showing a zero.
 */
export function pledgeRowLabel(
  state: string | null | undefined,
  amountCents: number | null | undefined
): string {
  const base = state ?? "You pledged";
  if (typeof amountCents !== "number" || amountCents <= 0) return base;
  return `${base} ${formatCents(amountCents)}`;
}

const TITLES: Record<StatKey, string> = {
  votes: "Your votes",
  comments: "Your comments",
  shares: "Your shares",
  questions: "Your questions",
  topics: "Your topics",
  boosts: "Your boosts",
  pledges: "Your pledges",
};

/**
 * The masthead rail's drill-down (Ankit: "modals on stats when you click").
 * V3ResponsiveModal pads its HEADER only — the content area is edge-to-edge,
 * so the body owns its padding and aligns to the header's gutter. Every row
 * links into its campaign, so even the stats are launchpads.
 */
export function StatModal({
  openKey,
  onClose,
  campaigns,
}: {
  openKey: StatKey | null;
  onClose: () => void;
  campaigns: Campaign[];
}) {
  const rows = openKey ? rowsFor(openKey, campaigns) : [];

  return (
    <V3ResponsiveModal
      isOpen={openKey !== null}
      onClose={onClose}
      title={openKey ? TITLES[openKey] : ""}
      maxWidth="max-w-lg"
    >
      {/* portal.tokens: the modal lives outside the page's .root, so the delphi
          tokens the marks and rows read must be re-fed here (g106). */}
      <ul className={`${portal.tokens} ${x.modalList}`}>
        {rows.map((r) => (
          <li key={r.id}>
            <NextLink href={r.href} className={x.rowLink}>
              <span className={x.markSm}>
                <PersonMark name={r.guestName} image={imageUrlOr(r.guestImageUrl ?? "")} />
              </span>
              <span className={x.rowBody}>
                <span className={x.rowLabel}>{r.primary}</span>
                {r.secondary && <span className={x.rowDetail}>{r.secondary}</span>}
              </span>
              {/* Right-aligned so a column of dates scans; absent rather than
                  a dash when the feed never recorded one. */}
              {actionDate(r.at) && (
                <span className={x.rowWhen}>
                  <time dateTime={r.at as string}>{actionDate(r.at)}</time>
                </span>
              )}
              <ArrowRight className={x.rowArrow} aria-hidden="true" />
            </NextLink>
          </li>
        ))}
        {rows.length === 0 && <li className={x.panelNote}>Nothing here yet.</li>}
      </ul>
    </V3ResponsiveModal>
  );
}
