import { Suspense } from "react";
import type { Metadata } from "next";
import e from "@/app/_shared/styles/explore.module.css";
import { SITE_URL } from "@/lib/seo";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { BrowsePageEffects } from "@/app/_shared/islands/BrowsePageEffects";
import { ArcPattern } from "@/app/_shared/sections/browse/ArcPattern";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { PollViewerVotes, PublishPollNumbers } from "@/app/_shared/sections/polls/islands/liveNumbers";
import { POLLS_BOARD_LIMIT } from "@/app/_shared/sections/polls/reads";
import { loadBoard, loadBoardNumbers } from "./_lib/loaders";
import { BOARD_FIT_ID, BOARD_FIT_ROOT, boardFitVars, cardParts } from "./_lib/boardFit";
import { BoardSkeleton } from "./_components/BoardSkeleton";
import { PollsBoard } from "./_components/islands/PollsBoard";

/**
 * /polls: built at deploy and refreshed daily (docs/routes/polls.md). The frame (hero) is static;
 * the board is its own `<Suspense>` with a skeleton of its size (fitted to the build's polls by a
 * `<style>` from the same read, `_lib/boardFit.ts`), filled from the daily tier at build. The current counts are a live
 * hole that hands its numbers to the cards (`PublishPollNumbers`), read by the board's rule so it never waits for the
 * board; a signed-in viewer's own votes on the board's polls come from a Server Action after hydration, asked only
 * when the hint says signed in (`PollViewerVotes`, rendered with the board); until then their cards show no vote
 * state. Islands: `PollsBoard` (search, facets, sort, the cards) and `BrowsePageEffects` (the page
 * view; signed-in state from `html[data-auth]`).
 */

const DESCRIPTION =
  "Vote on what happens next: which guest a show should push for, the shape of the episode, where the cause slice goes.";

export const metadata: Metadata = pageMetadata({
  title: "Polls | dLogos",
  description: DESCRIPTION,
  canonical: `${SITE_URL}/polls`,
  url: `${SITE_URL}/polls`,
});

async function Board() {
  const polls = await loadBoard();
  return (
    <>
      <PollsBoard polls={polls} />
      {/* The viewer's own votes on the board's polls (after hydration, hint-gated): no output of its own. */}
      <PollViewerVotes pollIds={polls.map((p) => p.id)} />
    </>
  );
}

/** The board skeleton's fit: this build's poll count and card shapes, a `<style>` (`_lib/boardFit.ts`). */
async function BoardFit() {
  const polls = await loadBoard();
  return <SkeletonFitStyle root={BOARD_FIT_ROOT} id={BOARD_FIT_ID} vars={boardFitVars(polls.map(cardParts), POLLS_BOARD_LIMIT)} />;
}

async function LiveNumbers() {
  return <PublishPollNumbers value={await loadBoardNumbers()} />;
}

export default function PollsIndexPage() {
  return (
    <>
      {/* A <style> fitting the board's skeleton to this build's polls: no box of its own. */}
      <Suspense>
        <BoardFit />
      </Suspense>
      <div className={e.root} data-polls-root>
        <BrowsePageEffects pageView={{ event: ANALYTICS_EVENTS.polls.pageView, props: { source: "direct_navigation" } }} />

        <section className={e.hero}>
          <ArcPattern className={e.heroArcs} size={430} />
          <div className={`${e.container} ${e.heroInner}`}>
            <h1 className={e.heroTitle}>Help shape the shows you love</h1>
          </div>
        </section>

        <Suspense fallback={<BoardSkeleton />}>
          <Board />
        </Suspense>
        {/* The live counts: handed to the cards, no output of its own. */}
        <Suspense>
          <LiveNumbers />
        </Suspense>
      </div>
    </>
  );
}
