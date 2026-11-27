import { cache } from "react";
import { connection } from "next/server";
import type { Poll } from "@/services/polls";
import { createDeployRead } from "@/app/_shared/lib/deployRead";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { livePollBoardNumbers, pollsBoardCached, type PollNumbers } from "@/app/_shared/sections/polls/reads";

/**
 * /POLLS' READS. The board (the top 48 public polls by votes, with their voter faces) is in the
 * daily tier: built at deploy, refreshed once a day (`app/_shared/sections/polls/reads.ts`); a
 * failed build read is read again per request (`createDeployRead`), then empty ("No polls are open
 * right now"). The live hole reads the board's current counts per request, by the board's rule (its
 * top 48 now) rather than the board's ids, so it never waits for the board's read; a signed-in
 * viewer's own votes are read in the browser for the board's polls, only when the hint says signed
 * in (`PollViewerVotes`, in the board's region).
 */

const read = createDeployRead("polls");

export const loadBoard = cache(() => read("board", () => pollsBoardCached(), [] as Poll[]));

/** Per request: the board's current counts (one statement, by the board's rule). Degrades to none. */
export async function loadBoardNumbers(): Promise<PollNumbers> {
  await connection();
  try {
    return await livePollBoardNumbers();
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[polls] live numbers failed", error);
    return { counts: {}, votes: {} };
  }
}
