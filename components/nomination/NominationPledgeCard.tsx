"use client";

import Link from "next/link";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatCents } from "@/lib/pledging/shared";
import {
  HOW_PLEDGING_WORKS,
  PLEDGE_CHARGE_CONDITION_SENTENCE,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_REVOCATION_SENTENCE,
} from "@/lib/pledging/copy";
import { useNominationPledgeData } from "@/components/nomination/useNominationPledgeData";
import { NOMINATION_PLEDGE_CARD_COPY as COPY } from "@/components/nomination/nominationPledgeCopy";
import { BACKING_FILL_PLEDGE } from "@/components/nomination/backingButtonFill";

/**
 * The pledge card in the sticky rail, under the sign form.
 *
 * ANATOMY FROM `NominationBoostCard`, deliberately: the `data-` attribute plus burst ring the
 * nav scrolls to, the "you already did this" strip at the top, social proof only when the
 * count is non-zero, and an info dialog behind a "?" rather than a paragraph in the card.
 *
 * ONE THING IT DOES NOT COPY. The boost card's three mount conditions all require
 * `speakerXHandle`, so an X-LESS NOMINEE GETS NO BOOST CARD AT ALL. This card keys on the
 * nominee's PROFILE ID, which every nominee has, and both of its reads do too. A handle is an
 * optional attribute of a nominee, not their identity.
 *
 * P5-R5: no founding-spots counter and no milestone ladder. The number, its backer count, and
 * the way in.
 */

export interface NominationPledgeCardProps {
  podcastId: string;
  /** Canonical nominee identity -- works for an X-less nominee, unlike the boost card. */
  nomineeProfileId: string;
  /** The show's `page_config.pledge_enabled`. */
  pledgeEnabled: boolean;
  currentProfileId?: string | null;
  /** Opens the takeover (Track A's pledge FlowEntry). */
  onOpenPledge?: () => void;
  /**
   * Is Track A's pledge takeover actually reachable?
   *
   * `useNominateFlowCutover`. With the flag OFF (the production default) the engage seam does
   * not route `ENGAGE_INTENTS.PLEDGE` to the nominate flow, so the intent falls through to the
   * old EngageModal -- whose four steps are vote / comment / rally / recommended and contain
   * no pledge step at all. A rendered Pledge button would then open the WRONG JOURNEY, which
   * is exactly the defect P5-R4 names about the dashboard's "Pledge more": the button lies.
   *
   * So the ACTION affordances gate on this and the PUBLIC READS do not. A total and a board
   * are facts about money already pledged and stay true whichever way the flag is set; only
   * the invitation to act has to be able to keep its promise.
   */
  pledgeFlowReady?: boolean;
  className?: string;
}

export function NominationPledgeCard({
  podcastId,
  nomineeProfileId,
  pledgeEnabled,
  currentProfileId,
  onOpenPledge,
  pledgeFlowReady = false,
  className = "",
}: NominationPledgeCardProps) {
  const { stats, board, isLoading, isError, myPledgeCents } = useNominationPledgeData({
    podcastId,
    nomineeProfileId,
    enabled: pledgeEnabled,
    // No limit of its own. It used to ask for 10 while every other surface asked for 5,
    // which bought the page a second request for the same board AND still lost the viewer's
    // own row once eleven people had pledged. One default, one key, one read.
  });

  if (!pledgeEnabled) return null;

  const hasBackers = stats.unique_backers > 0;

  /**
   * The viewer's own row, and therefore their rank.
   *
   * ONLY FROM A ROW WE ACTUALLY HAVE. A rank is a claim about a position on a board, so it is
   * rendered when the board says so and omitted otherwise -- an anonymous pledger is not on
   * the board by choice, and a pledge the webhook has not confirmed yet is not on it either.
   * Deriving one from the local mirror would be inventing a number.
   */
  const myRow = currentProfileId
    ? board.entries.find((entry) => entry.backer_id === currentProfileId)
    : undefined;

  return (
    // `data-pledge-card` is a stable selector, and the ONE thing it is for today is the
    // browser pass: AppShell dual-renders the rail, so a check has to find the VISIBLE copy
    // via `offsetParent !== null` the way the nav's boost scroll-to already does. The boost
    // card's `.boost-burst` ring is deliberately NOT copied -- nothing in P5 adds that class,
    // and a state style with no driver is dead decoration. It belongs with the nav-level
    // pledge CTA if P6 adds one.
    <div
      data-pledge-card
      className={`relative rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:backdrop-blur-sm ${className}`}
    >
      {myPledgeCents > 0 && (
        <div className="mb-4 -mt-1 rounded-lg border border-dld-gold2/40 bg-gradient-to-r from-dld-gold1/15 via-dld-gold2/15 to-dld-gold3/15 px-3 py-2">
          <p className="text-xs font-medium text-gray-900 dark:text-white">
            {COPY.yourPledgeLead}{" "}
            <span className="font-semibold text-dld-goldInk">{formatCents(myPledgeCents)}</span>
            {myRow ? (
              <>
                {" "}
                &middot; <span className="font-semibold tabular-nums">#{myRow.rank}</span>{" "}
                {COPY.onTheBoard}
              </>
            ) : null}
          </p>
          {/* The canonical destination for every lifecycle act is /pledges (revoke, renew,
              reaffirm, replace a card). Linking rather than duplicating those controls here
              keeps one place where money terms can be changed. */}
          <Link
            href="/pledges"
            className="mt-1 inline-block text-[11px] text-gray-500 underline-offset-2 hover:underline dark:text-gray-400"
          >
            {COPY.manageLink}
          </Link>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        {/* THREE STATES, AND THE MIDDLE ONE IS THE FIX. The label forked on `myPledgeCents`
            alone, which asks "has THIS READER pledged" -- a question whose "no" branch then
            asserted the founding pledge was still available. Every reader who had not pledged
            saw "Make the founding pledge" over a total with five backers under it. The
            founding claim is a fact about the BOARD, so it reads `hasBackers`; the reader's
            own state only chooses between "you have pledged" and "you have not". */}
        <p className="text-sm font-medium text-gray-600 dark:text-gray-400">
          {myPledgeCents > 0
            ? COPY.labelPledged
            : hasBackers
              ? COPY.labelSupport
              : COPY.labelEmpty}
        </p>
        <PledgeInfoDialog />
      </div>

      {isError ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{COPY.readFailed}</p>
      ) : isLoading ? (
        <div className="mb-4 h-10 w-32 animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
      ) : hasBackers ? (
        <div className="mb-4">
          <p className="font-author text-4xl font-black tabular-nums tracking-tight text-dld-goldInk">
            {formatCents(stats.total_amount_cents)}
          </p>
          {/* D7: never the total on its own. Social proof only when there is any, following
              the boost card's own rule -- a "0 backers" line is not proof of anything. */}
          <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">
            {COPY.backerCountLead}{" "}
            <span className="font-semibold text-gray-900 dark:text-white">
              {stats.unique_backers.toLocaleString()}
            </span>{" "}
            {COPY.backerCountTail(stats.unique_backers)}
          </p>
        </div>
      ) : (
        <p className="mb-4 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
          {PLEDGE_CHARGE_CONDITION_SENTENCE}
        </p>
      )}

      {/* ONE CTA (AR-1). The `hasSigned` fork is gone: the takeover writes the vote at its own
          submission when the fan has not cast one, so "Vote first to pledge" pointed at a
          requirement that no longer exists. `pledgeFlowReady` still gates -- with the cutover
          flag off there is no takeover, so the reads stay and the invitation goes.

          THE SAME GEOMETRY as the boost card's CTA and the same gold as the backing row's
          Pledge control. It was the app's default violet, which made the rail's two money
          buttons read as unrelated controls and spent the one colour a fan has learned
          means pledging on nothing. */}
      {!pledgeFlowReady ? null : (
        <button
          type="button"
          onClick={onOpenPledge}
          className={[
            "group relative overflow-hidden w-full h-12 rounded-lg",
            BACKING_FILL_PLEDGE,
            "transition-all duration-200 active:scale-[0.98]",
            "flex items-center justify-center gap-2",
            "font-author font-semibold text-[15px]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-gold3 focus-visible:ring-offset-1",
          ].join(" ")}
        >
          {myPledgeCents > 0 ? COPY.ctaChange : COPY.ctaPledge}
        </button>
      )}

      <p className="mt-3 text-center text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
        {PLEDGE_REVOCATION_SENTENCE}
      </p>
    </div>
  );
}

/** Every sentence from lib/pledging/copy.ts (D5), never retyped here. */
function PledgeInfoDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={COPY.infoDialogTrigger}
          className="flex h-6 w-6 items-center justify-center rounded-full border border-gray-300 text-gray-500 transition-colors hover:border-gray-400 hover:text-gray-700 dark:border-dld-white/20 dark:text-gray-400 dark:hover:border-dld-white/40 dark:hover:text-gray-200"
        >
          <span className="text-xs font-semibold">?</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-author text-2xl">{COPY.infoDialogTitle}</DialogTitle>
        </DialogHeader>
        <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-300">
          {HOW_PLEDGING_WORKS.map((line) => (
            <li key={line} className="flex gap-2">
              <span aria-hidden className="text-dld-violet">
                &bull;
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          {PLEDGE_NOT_DEDUCTIBLE_SENTENCE}
        </p>
      </DialogContent>
    </Dialog>
  );
}
