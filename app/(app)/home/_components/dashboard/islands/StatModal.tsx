"use client";

import { ArrowRight } from "lucide-react";
import { ResponsiveModal } from "@/app/_shared/islands/dialogs/ResponsiveModal";
import portal from "../portalTokens.module.css";
import x from "../fanHome.module.css";
import { formatCents } from "@/lib/pledging/shared";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { PersonMark } from "@/app/_shared/sections/nominationCard/Marks";
import type { Campaign } from "../lib/types";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * The masthead rail's drill-down — `prototypes/fan-home/components/StatModal.tsx`,
 * copied. Loaded on first open (`next/dynamic` in `DashboardBoard`), so the
 * modal's code stays out of the page's first load. The sample persona's
 * "questions" list is gone with the sample.
 */

export type StatKey = "votes" | "comments" | "shares" | "topics" | "boosts" | "pledges";

interface Row {
  id: string;
  guestName: string;
  guestImageUrl: string | null;
  primary: string;
  secondary: string;
  href: string;
  at?: string | null;
}

/** Absolute and locale-pinned: a receipt, and no hydration drift. */
function actionDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(t));
}

function withDate(verb: string, iso: string | null | undefined): string {
  const d = actionDate(iso);
  return d ? `${verb} ${d}` : verb;
}

/** The pledge row's sentence: the state, carrying the amount when it resolved. */
function pledgeRowLabel(state: string | null | undefined, amountCents: number | null | undefined): string {
  const base = state ?? "You pledged";
  if (typeof amountCents !== "number" || amountCents <= 0) return base;
  return `${base} ${formatCents(amountCents)}`;
}

function rowsFor(key: StatKey, campaigns: Campaign[]): Row[] {
  const base = (c: Campaign) => ({ id: c.id, guestName: c.guestName, guestImageUrl: c.guestImageUrl, href: c.href });
  switch (key) {
    case "votes":
      return campaigns
        .filter((c) => c.steps.voted)
        .map((c) => ({ ...base(c), primary: `${c.guestName} on ${c.podcastName}`, secondary: withDate("You voted", c.votedOn), at: c.votedOn }));
    case "comments":
      return campaigns.filter((c) => c.steps.commented).map((c) => ({
        ...base(c),
        primary: c.myComment ? `"${c.myComment}"` : `${c.guestName} on ${c.podcastName}`,
        secondary: c.myComment ? `On ${c.guestName} on ${c.podcastName}` : withDate("You commented", c.stepDates?.commented),
        at: c.stepDates?.commented,
      }));
    case "shares":
      return campaigns.filter((c) => c.steps.shared).map((c) => ({
        ...base(c),
        primary: `${c.guestName} on ${c.podcastName}`,
        secondary: c.sharedOn ? `Shared on ${c.sharedOn}` : withDate("You shared this", c.stepDates?.shared),
        at: c.stepDates?.shared,
      }));
    case "topics":
      return campaigns.filter((c) => c.steps.topic).map((c) => ({
        ...base(c),
        primary: c.myTopic ? `"${c.myTopic}"` : `${c.guestName} on ${c.podcastName}`,
        secondary: c.myTopic ? `For ${c.guestName} on ${c.podcastName}` : withDate("You filed a topic", c.stepDates?.topic),
        at: c.stepDates?.topic,
      }));
    case "boosts":
      return campaigns.filter((c) => c.steps.boosted).map((c) => ({
        ...base(c),
        primary: `${c.guestName} on ${c.podcastName}`,
        secondary: withDate("You boosted this", c.stepDates?.boosted),
        at: c.stepDates?.boosted,
      }));
    case "pledges":
      return campaigns.filter((c) => c.pledgeState !== undefined).map((c) => ({
        ...base(c),
        primary: `${c.guestName} on ${c.podcastName}`,
        secondary: withDate(pledgeRowLabel(c.pledgeState, c.pledgeAmountCents), c.stepDates?.pledged),
        at: c.stepDates?.pledged,
      }));
  }
}

const TITLES: Record<StatKey, string> = {
  votes: "Your votes",
  comments: "Your comments",
  shares: "Your shares",
  topics: "Your topics",
  boosts: "Your boosts",
  pledges: "Your pledges",
};

export function StatModal({ openKey, onClose, campaigns }: { openKey: StatKey | null; onClose: () => void; campaigns: Campaign[] }) {
  const rows = openKey ? rowsFor(openKey, campaigns) : [];

  return (
    <ResponsiveModal isOpen={openKey !== null} onClose={onClose} title={openKey ? TITLES[openKey] : ""} maxWidth="max-w-lg">
      {/* portal.tokens: the modal lives outside the page's .root, so the site tokens are re-fed here. */}
      <ul className={`${portal.tokens} ${x.modalList}`}>
        {rows.map((r) => (
          <li key={r.id}>
            <SiteLink href={r.href} className={x.rowLink}>
              <span className={x.markSm}>
                <PersonMark name={r.guestName} image={r.guestImageUrl ? imageUrlOr(r.guestImageUrl) : null} />
              </span>
              <span className={x.rowBody}>
                <span className={x.rowLabel}>{r.primary}</span>
                {r.secondary && <span className={x.rowDetail}>{r.secondary}</span>}
              </span>
              {actionDate(r.at) && (
                <span className={x.rowWhen}>
                  <time dateTime={r.at as string}>{actionDate(r.at)}</time>
                </span>
              )}
              <ArrowRight className={x.rowArrow} aria-hidden="true" />
            </SiteLink>
          </li>
        ))}
        {rows.length === 0 && <li className={x.panelNote}>Nothing here yet.</li>}
      </ul>
    </ResponsiveModal>
  );
}
