"use client";

import React, { useEffect, useState } from "react";
import NextLink from "next/link";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PersonMark } from "@/components/explore-delphi/Marks";
import { NominationCard } from "@/components/nomination/card/NominationCard";
import { nominationActivityKey, type NominationActivity } from "@/lib/nomination/activityTypes";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import s from "@/components/explore-delphi/explore.module.css";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import {
  STEP_META,
  cardPrimaryFor,
  formatCount,
  goalCaption,
  nextStep,
  provenSteps,
  selfActivity,
  stepsDone,
  visibleSteps,
} from "./fanLogic";
import type { Campaign } from "./types";

/**
 * The heart of the launchpad: one card per nomination the fan backs, on
 * /explore's card anatomy (nomCard) — marks pair with the blinker arrow /
 * name / show line / hairline / count. The step tracker plus the next-step CTA
 * are the only things this page adds, and they are the reason it exists.
 *
 * The view toggle is /explore's own segment control rather than the studio's
 * ViewToggle: host-studio-4's design system is confined to Host Studio (d11),
 * so a delphi surface must not reach into it for chrome.
 */

const proxied = (url: string | null): string | null => (url ? getProxiedImageUrl(url) : null);

/**
 * THE TRACKER LINE — one reserved line per card, in one of three states.
 *
 *  1. History readable -> the checklist as dots (done = gold, next = violet,
 *     rest = hairline) plus an `N of M done` caption. Each dot is a real
 *     tooltip trigger naming its action — "not clear what done means, on hover
 *     should show the action" (Ankit).
 *  2. History UNREADABLE -> gold check chips for what the whole-history batch
 *     reads actually proved. Hollow dots would assert "not done" about work the
 *     paginated activity feed simply never reached, which is the stepsKnown
 *     invariant; the sentence this replaces ("Open it to pick up where you left
 *     off.") claimed nothing AND showed nothing.
 *  3. Nothing proven -> empty, and STILL 20px tall. The line is reserved either
 *     way, which is what keeps a row of cards bottoming out flat.
 *
 * `pledgingUi` is passed in rather than read here: the page reads the hook once
 * (FanHomeView) instead of once per card, and a pure ladder means a card can
 * never render "N of 6" on a deployment whose sixth rung does not exist.
 */
function StepTracker({
  campaign,
  pledgingUi,
  align = "center",
}: {
  campaign: Campaign;
  pledgingUi: boolean;
  align?: "center" | "start";
}) {
  const cls = `${x.tracker} ${align === "center" ? x.trackerCenter : ""}`.trim();

  if (!campaign.stepsKnown) {
    const proven = provenSteps(campaign, pledgingUi);
    return (
      <div className={cls} data-tracker={proven.length > 0 ? "chips" : "none"}>
        {proven.map((step) => (
          <span key={step} className={x.trackChip} data-step={step}>
            <span className={x.chipCheck} aria-hidden="true">
              ✓
            </span>
            {STEP_META[step].done}
          </span>
        ))}
      </div>
    );
  }

  const steps = visibleSteps(pledgingUi);
  const next = nextStep(campaign, pledgingUi);
  const done = stepsDone(campaign, pledgingUi);

  return (
    <div
      className={cls}
      data-tracker="dots"
      aria-label={`${done} of ${steps.length} actions done`}
    >
      {steps.map((step) => {
        const isDone = campaign.steps[step];
        const isNext = step === next;
        const tip = isDone
          ? step === "voted" && campaign.votedOn
            ? `${STEP_META.voted.done} ${campaign.votedOn}`
            : `${STEP_META[step].done}`
          : isNext
            ? `Next: ${STEP_META[step].todo.toLowerCase()}`
            : STEP_META[step].todo;
        return (
          <Tooltip key={step} delayDuration={100}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-step={step}
                data-done={isDone}
                aria-label={tip}
                className={`${x.dot} ${isDone ? x.dotDone : isNext ? x.dotNext : x.dotTodo}`}
              />
            </TooltipTrigger>
            <TooltipContent side="top">{tip}</TooltipContent>
          </Tooltip>
        );
      })}
      <span className={x.tcap}>
        {done === steps.length ? `All ${steps.length} done` : `${done} of ${steps.length} done`}
      </span>
    </div>
  );
}

/** This campaign's rows out of the board-wide activity map, if it has any. */
function activityFor(
  activity: Record<string, NominationActivity[]> | undefined,
  campaign: Campaign,
): NominationActivity[] | undefined {
  if (!activity || !campaign.podcastId) return undefined;
  const key = nominationActivityKey({
    podcastId: campaign.podcastId,
    nomineeProfileId: campaign.nomineeProfileId ?? null,
    xHandle: campaign.nomineeXHandle ?? null,
  });
  return key ? activity[key] : undefined;
}

/**
 * A campaign card is THE nomination card plus the two things this page exists
 * for, handed in through its slots: the step tracker and this fan's next move.
 *
 * The anatomy, the share bubble, the money-outranks-votes rule and the live
 * ticker all come from the shared component, so a nomination the fan backs
 * looks the same here as it does on /explore. What is local is only what is
 * genuinely local: `primaryAction` replaces the card's Vote button with the
 * fan's actual next act — they have already voted, that is why the campaign is
 * on their board.
 *
 * EVERY CARD GETS A PRIMARY. The old no-primary state (`showVote={false}` with
 * no `primaryAction`) left a card whose history could not be read with no way
 * forward at all, under a sentence that admitted as much. `cardPrimaryFor`
 * always answers, so that state is gone rather than handled.
 *
 * AND EVERY CARD KEEPS ITS STAT BLOCK. `hideEmptyStats` is gone too: with the
 * count coming from the whole-history batch there is a real number for every
 * row, and while it is in flight the numeral SHIMMERS rather than the block
 * vanishing — dropping it cost the card its hairline, its 26px numeral and its
 * meta line, which is the height the row then had to smear somewhere else.
 */
function CampaignCard({
  campaign,
  pledgingUi,
  activity,
  activityAsOf,
}: {
  campaign: Campaign;
  pledgingUi: boolean;
  activity?: NominationActivity[];
  activityAsOf?: string;
}) {
  const primary = cardPrimaryFor(campaign, pledgingUi);
  /*
   * A quiet room, but the fan's own vote is dated: the line says so rather than
   * sitting blank. Room activity always wins — other people moving is the
   * better line, and it is the one this card is nominally about.
   */
  const rows = activity && activity.length > 0 ? activity : selfActivity(campaign, activityAsOf);

  return (
    <NominationCard
      surface="fan_home_board"
      dataAttrs={{ "data-campaign": campaign.id }}
      guestName={campaign.guestName}
      guestImage={proxied(campaign.guestImageUrl)}
      podcastName={campaign.podcastName}
      podcastImage={proxied(campaign.podcastImageUrl || null)}
      href={campaign.href}
      podcastId={campaign.podcastId}
      xHandle={campaign.nomineeXHandle}
      nomineeProfileId={campaign.nomineeProfileId}
      votes={campaign.votes}
      pledgeTotalCents={campaign.pledgeTotalCents}
      boostTotalCents={campaign.boostTotalCents}
      // The transient state, and the only one: until a read answers, the lead
      // is a shimmer the width of the numeral it stands in for. Never a 0 — that
      // is a claim ("nobody wants this") about a nomination this fan backs — and
      // never a dropped block, which would cost the card ~45px of its anatomy.
      weakVoteLead={
        campaign.votesKnown ? undefined : (
          <>
            <span className={x.numShimmer} aria-hidden="true" />
            <span aria-hidden="true"> Votes</span>
            <span className="sr-only">Vote count loading</span>
          </>
        )
      }
      activity={rows}
      activityAsOf={activityAsOf}
      primaryAction={primary}
      footerSlot={<StepTracker campaign={campaign} pledgingUi={pledgingUi} />}
    />
  );
}

/**
 * The same board as a scannable table — and literally the same two functions
 * behind it (`StepTracker`, `cardPrimaryFor`), so a card and its row can never
 * disagree about what the fan has done or what comes next.
 */
function CampaignTable({ campaigns, pledgingUi }: { campaigns: Campaign[]; pledgingUi: boolean }) {
  // The weekly column only exists when at least one row can actually report
  // one — an always-blank column reads as a broken feature.
  const showWeek = campaigns.some((c) => (c.votesThisWeek ?? 0) > 0);

  return (
    <div className={`${x.panel} ${x.tableWrap}`}>
      <table className={x.table}>
        <thead>
          <tr>
            <th className={x.th}>Nomination</th>
            <th className={`${x.th} ${x.tdRight}`}>Votes</th>
            {showWeek && <th className={`${x.th} ${x.tdRight}`}>This week</th>}
            <th className={x.th}>Next goal</th>
            <th className={x.th}>Your actions</th>
            <th className={x.th}>Next action</th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((c) => {
            const primary = cardPrimaryFor(c, pledgingUi);
            return (
              <tr key={c.id} data-campaign-row={c.id}>
                <td className={x.td}>
                  <NextLink href={c.href} className={x.tableName}>
                    {/* The sidebar's nomination mark: the nominee's face with
                        the show's artwork pinned to its corner, so one glyph
                        carries the whole pairing in a table cell. */}
                    <span className={x.pairMark}>
                      <span className={x.markSm}>
                        <PersonMark name={c.guestName} image={proxied(c.guestImageUrl)} />
                      </span>
                      {c.podcastImageUrl && (
                        <img
                          src={proxied(c.podcastImageUrl) ?? ""}
                          alt=""
                          aria-hidden="true"
                          className={x.pairBadge}
                        />
                      )}
                    </span>
                    <span>
                      <span className={x.cellName}>{c.guestName}</span>
                      <span className={x.rowDetail}>on {c.podcastName}</span>
                    </span>
                  </NextLink>
                </td>
                <td className={`${x.td} ${x.tdRight} ${x.tdName}`}>
                  {/* Same rule as the card: a count nobody has answered yet
                      shimmers, and a real one prints. Never a 0. */}
                  {c.votesKnown ? (
                    formatCount(c.votes)
                  ) : (
                    <>
                      <span className={x.numShimmer} aria-hidden="true" />
                      <span className="sr-only">Vote count loading</span>
                    </>
                  )}
                </td>
                {showWeek && (
                  <td className={`${x.td} ${x.tdRight} ${x.deltaUp}`}>
                    {(c.votesThisWeek ?? 0) > 0 ? `↑ ${c.votesThisWeek}` : ""}
                  </td>
                )}
                <td className={x.td}>{c.votesKnown ? goalCaption(c.votes) : ""}</td>
                <td className={x.td}>
                  <StepTracker campaign={c} pledgingUi={pledgingUi} align="start" />
                </td>
                <td className={x.td}>
                  {/* One button shape for the whole column, and one ladder with
                      the cards. "View nomination" used to sit here as the
                      fallback, which is a dead end in a column whose job is the
                      next move — and the name cell already links to the page. */}
                  <NextLink
                    href={primary.href}
                    className={x.tableBtnPrimary}
                    data-row-primary=""
                    aria-label={primary.ariaLabel}
                  >
                    {primary.label}
                  </NextLink>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** How many campaigns a page of the board shows before "Load more" (Ankit). */
const PAGE_SIZE = 12;

export function CampaignBoard({
  campaigns,
  pledgingUi = false,
  activity,
  activityAsOf,
}: {
  campaigns: Campaign[];
  /**
   * Is the pledging UI on? Read ONCE by the page and drilled down, so fifty
   * cards do not each call the hook — and so the checklist ladder is five rungs
   * on production and six only where the sixth is reachable. Defaults to the
   * production answer.
   */
  pledgingUi?: boolean;
  /** Keyed `<podcastId>:<nomineeProfileId|handle>` — see nominationActivityKey. */
  activity?: Record<string, NominationActivity[]>;
  activityAsOf?: string;
}) {
  const [view, setView] = useState<"cards" | "table">("cards");
  const [shown, setShown] = useState(PAGE_SIZE);
  // A fan who backs 50 nominations should not scroll past all of them to reach
  // the rest of the page. Reset when the list itself changes, or a fan who
  // expanded and then had a campaign resolve would keep a stale window.
  useEffect(() => setShown(PAGE_SIZE), [campaigns.length]);
  if (campaigns.length === 0) return null;

  const visible = campaigns.slice(0, shown);
  const remaining = campaigns.length - visible.length;

  return (
    <TooltipProvider delayDuration={100}>
      <section aria-labelledby="campaigns-h">
        <div className={s.sectionHeadRow}>
          <div>
            <div className={x.eyebrowRule}>
              <span className={x.eyebrow}>Pick up where you left off</span>
            </div>
            <h2 id="campaigns-h" className={s.sectionTitle}>
              Your nominations
              <span className={x.countBadge} aria-hidden="true">
                {campaigns.length}
              </span>
              <span className="sr-only">
                {campaigns.length} {campaigns.length === 1 ? "nomination" : "nominations"}
              </span>
            </h2>
          </div>
          {/* /explore's own segment control, so the page has one toggle
              grammar with the rest of the delphi surfaces. */}
          <div className={s.sortSeg} role="group" aria-label="Change layout">
            {(["cards", "table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                data-campaign-view={v}
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`${s.sortSegBtn} ${view === v ? s.sortSegOn : ""}`}
              >
                {v === "cards" ? "Cards" : "Table"}
              </button>
            ))}
          </div>
        </div>

        {view === "cards" ? (
          <div className={x.rail}>
            {visible.map((c) => (
              <CampaignCard
                key={c.id}
                campaign={c}
                pledgingUi={pledgingUi}
                activity={activityFor(activity, c)}
                activityAsOf={activityAsOf}
              />
            ))}
          </div>
        ) : (
          <CampaignTable campaigns={visible} pledgingUi={pledgingUi} />
        )}

        {remaining > 0 && (
          <div className={x.loadMoreRow}>
            <button
              type="button"
              data-load-more
              className={x.loadMoreBtn}
              onClick={() => setShown((n) => n + PAGE_SIZE)}
            >
              Load {Math.min(remaining, PAGE_SIZE)} more
              <span className="sr-only"> nominations, {remaining} remaining</span>
            </button>
          </div>
        )}
      </section>
    </TooltipProvider>
  );
}
