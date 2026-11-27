import { runMilestoneReconcile } from "../queue/jobs/milestoneReconcile";
import { contentHash } from "../services/milestones/hash";
import { STALE_POSTING_MS, reconcileAmbiguousPosts } from "../services/milestones/reconcile";
import type { AmbiguousPostRow, MilestoneStore } from "../services/milestones/types";
import type { XClient } from "../services/x/client";

const SENT_TEXT = "20 fans want @naval on JRE. Add your vote: https://dlogos.xyz/podcasts/jre/guests/naval";
/** What the timeline serves back: X rewrote the link to t.co. */
const TIMELINE_TEXT = "20 fans want @naval on JRE. Add your vote: https://t.co/abc123";

const NOW = new Date("2026-08-18T12:00:00.000Z");

function row(over: Partial<AmbiguousPostRow> = {}): AmbiguousPostRow {
  return {
    id: "post-1",
    event_id: "ev-1",
    content: SENT_TEXT,
    content_hash: contentHash(SENT_TEXT),
    created_at: new Date(NOW.getTime() - 10 * 60 * 1000).toISOString(),
    ...over,
  };
}

function makeStore(rows: AmbiguousPostRow[]) {
  const sent: Array<{ id: string; tweetId: string }> = [];
  const windows: Array<{ olderThan: string; newerThan: string }> = [];
  const store = {
    listAmbiguousPosts: async (olderThan: string, newerThan: string) => {
      windows.push({ olderThan, newerThan });
      return rows;
    },
    markPostSent: async (id: string, tweetId: string) => {
      sent.push({ id, tweetId });
    },
  } as unknown as MilestoneStore;
  return { store, sent, windows };
}

function makeClient(tweets: Array<{ id: string; text: string }>) {
  const client = {
    calls: 0,
    resolveOwnUserId: async () => "u1",
    listRecentTweets: async () => {
      client.calls += 1;
      return tweets;
    },
  } as unknown as XClient & { calls: number };
  return client;
}

describe("reconcileAmbiguousPosts", () => {
  it("matches a post whose link X rewrote to t.co, and records it as sent", async () => {
    const { store, sent } = makeStore([row()]);
    const client = makeClient([{ id: "tw-77", text: TIMELINE_TEXT }]);

    const report = await reconcileAmbiguousPosts({ store, client, now: () => NOW });

    expect(sent).toEqual([{ id: "post-1", tweetId: "tw-77" }]);
    expect(report).toMatchObject({ checked: 1, matched: 1, unmatched: 0 });
  });

  it("leaves a post that is not on the timeline alone, rather than guessing either way", async () => {
    const { store, sent } = makeStore([row()]);
    const client = makeClient([{ id: "tw-1", text: "something else entirely" }]);

    const report = await reconcileAmbiguousPosts({ store, client, now: () => NOW });

    expect(sent).toEqual([]);
    expect(report).toMatchObject({ checked: 1, matched: 0, unmatched: 1 });
  });

  it("asks for a window that excludes the last two minutes and stops at 24 hours", async () => {
    // Younger than two minutes the send may still be in flight; older than a day
    // the timeline read (100 tweets) can no longer be trusted to still hold it.
    const { store, windows } = makeStore([]);
    const client = makeClient([]);
    await reconcileAmbiguousPosts({ store, client, now: () => NOW });

    expect(windows).toHaveLength(1);
    expect(windows[0].olderThan).toBe(new Date(NOW.getTime() - 2 * 60 * 1000).toISOString());
    expect(windows[0].newerThan).toBe(new Date(NOW.getTime() - 24 * 60 * 60 * 1000).toISOString());
  });

  it("does not read the timeline when there is nothing to reconcile", async () => {
    const { store } = makeStore([]);
    const client = makeClient([{ id: "tw-1", text: TIMELINE_TEXT }]);
    const report = await reconcileAmbiguousPosts({ store, client, now: () => NOW });
    expect(client.calls).toBe(0);
    expect(report).toMatchObject({ checked: 0, matched: 0 });
  });

  it("never hands the same tweet to two rows", async () => {
    // Two ambiguous rows carrying identical text: at most one of them is that tweet.
    const { store, sent } = makeStore([row({ id: "post-1" }), row({ id: "post-2" })]);
    const client = makeClient([{ id: "tw-77", text: TIMELINE_TEXT }]);

    const report = await reconcileAmbiguousPosts({ store, client, now: () => NOW });

    expect(sent).toEqual([{ id: "post-1", tweetId: "tw-77" }]);
    expect(report).toMatchObject({ checked: 2, matched: 1, unmatched: 1 });
  });

  it("reads the timeline once for the whole sweep", async () => {
    const { store } = makeStore([row({ id: "post-1" }), row({ id: "post-2", content_hash: "nope" })]);
    const client = makeClient([{ id: "tw-77", text: TIMELINE_TEXT }]);
    await reconcileAmbiguousPosts({ store, client, now: () => NOW });
    expect(client.calls).toBe(1);
  });
});

/**
 * The sweep is the natural owner of a stranded `posting` row: it runs every half
 * hour, while BOOT (main.ts) runs only on a deploy. Left to boot alone, a DB blip
 * right after a successful send strands the row until someone ships something —
 * routinely past the 24 hours in which a timeline read can still resolve it.
 */
describe("runMilestoneReconcile", () => {
  it("reaps a posting row stranded past ten minutes, and resolves it in the same sweep", async () => {
    const stranded = row({ id: "post-9" });
    let ambiguous: AmbiguousPostRow[] = [];
    const reapWindows: string[] = [];
    const sent: Array<{ id: string; tweetId: string }> = [];
    const store = {
      // The row only APPEARS as ambiguous once the reap has moved it, so the
      // sweep finding it is proof the reap ran first.
      reapStalePostingRows: async (olderThan: string) => {
        reapWindows.push(olderThan);
        ambiguous = [stranded];
        return 1;
      },
      listAmbiguousPosts: async () => ambiguous,
      markPostSent: async (id: string, tweetId: string) => {
        sent.push({ id, tweetId });
      },
    } as unknown as MilestoneStore;
    const client = makeClient([{ id: "tw-9", text: TIMELINE_TEXT }]);

    const report = await runMilestoneReconcile({ store, client, now: () => NOW });

    expect(reapWindows).toEqual([new Date(NOW.getTime() - STALE_POSTING_MS).toISOString()]);
    expect(report.reaped).toBe(1);
    expect(sent).toEqual([{ id: "post-9", tweetId: "tw-9" }]);
  });

  it("sweeps anyway when the reap throws: an already-ambiguous row is not its hostage", async () => {
    const { store, sent } = makeStore([row()]);
    (store as unknown as { reapStalePostingRows: () => Promise<number> }).reapStalePostingRows = async () => {
      throw new Error("db blip");
    };
    const client = makeClient([{ id: "tw-77", text: TIMELINE_TEXT }]);

    const report = await runMilestoneReconcile({ store, client, now: () => NOW });

    expect(report.reaped).toBe(0);
    expect(sent).toEqual([{ id: "post-1", tweetId: "tw-77" }]);
  });
});
