import React, { useCallback } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { useRouter } from "next/router";
import {
  DEFAULT_RUN_SIZE,
  DeepenPanel,
  KeyLegend,
  MatchDeck,
  MatchHeader,
  MatchSidePanels,
  MatchSummary,
  matchDeckData,
  useMatchDeck,
} from "@/prototypes/match/components";
import type { MatchItem } from "@/prototypes/match/components";

/**
 * Match — a daily deck of suggested nominations you swipe through.
 *
 * Prototype only: the deck is static (`prototypes/match/components/data.ts`),
 * nothing is written back, and no vote or pledge is real. Live rooms link out
 * to their actual nomination pages so the deck can be checked against the
 * product it's proposing.
 *
 * `?deck=<3-16>` shortens or lengthens the run, so variants can be compared
 * without a second page the way `/prototypes/debate-2` does it.
 */
const MIN_RUN = 3;
const MAX_RUN = 16;

function parseRunSize(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isFinite(value)) return DEFAULT_RUN_SIZE;
  return Math.min(MAX_RUN, Math.max(MIN_RUN, Math.round(value)));
}

function MatchExperience({ runSize }: { runSize: number }) {
  const router = useRouter();
  const {
    stack,
    cursor,
    size,
    phase,
    decisions,
    tally,
    deepen,
    remaining,
    decide,
    patchDeepen,
    advanceDeepen,
    closeDeepen,
    undo,
    extend,
  } = useMatchDeck(matchDeckData, { runSize });

  const openRoom = useCallback(
    (item: MatchItem) => {
      if (item.href) void router.push(item.href);
    },
    [router]
  );

  const deepenItem = deepen ? matchDeckData.find((i) => i.id === deepen.itemId) : undefined;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8">
      <MatchHeader done={Math.min(cursor, size)} size={size} decisions={decisions} />

      {phase === "summary" ? (
        <MatchSummary
          tally={tally}
          decisions={decisions}
          deck={matchDeckData}
          size={size}
          remaining={remaining}
          onExtend={extend}
        />
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_260px]">
          <KeyLegend />
          <MatchDeck
            stack={stack}
            position={Math.min(cursor + 1, size)}
            total={size}
            locked={Boolean(deepen)}
            onDecide={decide}
            onOpenRoom={openRoom}
          />
          <MatchSidePanels
            tally={tally}
            decisions={decisions}
            deck={matchDeckData}
            done={Math.min(cursor, size)}
            size={size}
            onUndo={undo}
          />
        </div>
      )}

      {deepen && deepenItem && (
        <DeepenPanel
          item={deepenItem}
          state={deepen}
          onPatch={patchDeepen}
          onAdvance={advanceDeepen}
          onClose={closeDeepen}
        />
      )}
    </div>
  );
}

/**
 * The `.preview` extension does NOT keep this page out of a production build —
 * it only renames the route. `pageExtensions` drops `preview.tsx` in production,
 * so Next falls back to matching plain `.tsx` and serves this file at
 * `/prototypes/match.preview` instead. (Every older `*.preview.tsx` prototype is
 * publicly reachable on dlogos.xyz that way today — see docs/tech-debt.md.)
 *
 * So the page 404s itself in a production build. Same constant that hides the
 * sidebar entry, so the route and the link can never disagree.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function MatchPrototypePage() {
  const router = useRouter();

  // The run size seeds `useMatchDeck`'s initial state, so wait for the query
  // before mounting — and remount on change rather than trying to resize a
  // deck someone is already partway through.
  if (!router.isReady) return <div className="min-h-screen" />;

  const runSize = parseRunSize(router.query.deck);

  return (
    <>
      <Head>
        <title>Match · dLogos prototype</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <MatchExperience key={runSize} runSize={runSize} />
    </>
  );
}
