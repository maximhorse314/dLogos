import { leaderboardSetHash } from "../services/milestones/hash";
import { MAX_ATTEMPTS, postManualMilestone, postMilestoneEvents } from "../services/milestones/post";
import type {
  MilestoneEventRow,
  MilestoneRuleRow,
  MilestoneStore,
  UpdateEventInput,
  UpdatePostInput,
} from "../services/milestones/types";
import {
  PostingDisabledError,
  XIndeterminateError,
  XRequestNotSentError,
  type XClient,
} from "../services/x/client";

const PODCAST = { id: "pod-1", name: "JRE", slug: "jre" };
const PROFILE = {
  id: "prof-1",
  first_name: "Naval",
  last_name: "Ravikant",
  username: "naval",
  slug: "naval-ravikant",
  x_handle: "@naval",
};

function event(over: Partial<MilestoneEventRow> = {}): MilestoneEventRow {
  return {
    id: "ev-1",
    rule_key: "nomination.votes",
    entity_type: "nomination",
    podcast_id: PODCAST.id,
    profile_id: PROFILE.id,
    threshold: 5,
    metric_value: 5,
    set_hash: null,
    attempts: 0,
    status: "claimed",
    created_at: new Date().toISOString(),
    error: null,
    ...over,
  };
}

function rule(over: Partial<MilestoneRuleRow> = {}): MilestoneRuleRow {
  return { rule_key: "nomination.votes", entity_type: "nomination", enabled: true, ladder: [5], cadence: null, ...over };
}

interface Recorded {
  posts: Array<{ id: string } & Record<string, unknown>>;
  postPatches: Array<{ id: string } & UpdatePostInput>;
  eventPatches: Array<{ id: string } & UpdateEventInput>;
  overrideLookups: Array<{ ruleKey: string; kind: string; podcastId: string | null; profileId: string | null }>;
}

function makeStore(over: Partial<MilestoneStore> = {}) {
  const rec: Recorded = { posts: [], postPatches: [], eventPatches: [], overrideLookups: [] };
  let seq = 0;
  const base: Partial<MilestoneStore> = {
    getEvent: async () => event(),
    getLatestPostForEvent: async () => null,
    getRule: async () => rule(),
    getTweetConfig: async () => ({ enabled: true, test_mode: false, x_posting_enabled: true }),
    getDefaultTemplate: async () => null,
    getOverride: async (ruleKey, ref) => {
      rec.overrideLookups.push({ ruleKey, kind: ref.kind, podcastId: ref.podcastId, profileId: ref.profileId });
      return null;
    },
    getPodcast: async () => PODCAST,
    getProfile: async () => PROFILE,
    getTopThree: async () => null,
    maxSentThreshold: async () => null,
    insertPost: async (input) => {
      seq += 1;
      const id = `post-${seq}`;
      rec.posts.push({ id, ...(input as unknown as Record<string, unknown>) });
      return { id };
    },
    updatePost: async (id, patch) => {
      rec.postPatches.push({ id, ...patch });
    },
    markPostSent: async (id, tweetId) => {
      rec.postPatches.push({ id, status: "sent", tweet_id: tweetId });
    },
    updateEvent: async (id, patch) => {
      rec.eventPatches.push({ id, ...patch });
    },
  };
  return { store: { ...base, ...over } as MilestoneStore, rec };
}

function makeClient(over: Partial<XClient> = {}): XClient & { calls: number } {
  const client = {
    calls: 0,
    createTweet: async () => {
      client.calls += 1;
      return { id: "tw-1" };
    },
    uploadMediaFromUrl: async () => "media-1",
    resolveOwnUserId: async () => "u1",
    listRecentTweets: async () => [],
    ...over,
  } as XClient & { calls: number };
  return client;
}

describe("the happy path", () => {
  it("writes the posting row FIRST, then sends, then records sent + done", async () => {
    const { store, rec } = makeStore();
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(rec.posts).toHaveLength(1);
    expect(rec.posts[0]).toMatchObject({
      event_id: "ev-1",
      rule_key: "nomination.votes",
      entity_type: "nomination",
      podcast_id: "pod-1",
      profile_id: "prof-1",
      source: "auto",
      is_test: false,
    });
    // The hash is written with the row, before anything is sent — it is what the
    // reconcile has to match a tweet against when the outcome is never learned.
    expect(String(rec.posts[0].content_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(rec.postPatches).toEqual([{ id: "post-1", status: "sent", tweet_id: "tw-1" }]);
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-1", status: "done", error: null });
    expect(report.posted).toEqual([{ eventId: "ev-1", postId: "post-1", tweetId: "tw-1" }]);
  });
});

describe("the two switches and the rule flag, re-checked at post time", () => {
  it("returns the event to pending when x_posting_enabled went false after the claim", async () => {
    const { store, rec } = makeStore({
      getTweetConfig: async () => ({ enabled: true, test_mode: false, x_posting_enabled: false }),
    });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(client.calls).toBe(0);
    expect(rec.posts).toHaveLength(0);
    expect(rec.eventPatches).toEqual([{ id: "ev-1", status: "pending", claimed_at: null }]);
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "posting-disabled" }]);
  });

  it("fails closed when the config row cannot be read at all", async () => {
    const { store } = makeStore({ getTweetConfig: async () => null });
    const report = await postMilestoneEvents(["ev-1"], { store, client: makeClient() });
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "posting-disabled" }]);
  });

  it("returns the event to pending when the rule was turned off after the claim", async () => {
    const { store, rec } = makeStore({ getRule: async () => rule({ enabled: false }) });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });
    expect(client.calls).toBe(0);
    expect(rec.eventPatches).toEqual([{ id: "ev-1", status: "pending", claimed_at: null }]);
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "rule-disabled" }]);
  });

  it("neither switch consumes an attempt: turning posting off is not the event's fault", async () => {
    const { store, rec } = makeStore({
      getEvent: async () => event({ attempts: 2 }),
      getTweetConfig: async () => ({ enabled: true, test_mode: false, x_posting_enabled: false }),
    });
    await postMilestoneEvents(["ev-1"], { store, client: makeClient() });
    expect(rec.eventPatches[0].attempts).toBeUndefined();
  });
});

describe("what must never be posted", () => {
  it("never acts on a baseline event", async () => {
    const { store, rec } = makeStore({ getEvent: async () => event({ status: "baseline" }) });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });
    expect(client.calls).toBe(0);
    expect(rec.posts).toHaveLength(0);
    expect(rec.eventPatches).toHaveLength(0);
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "not-actionable:baseline" }]);
  });

  it("never re-posts an event already done", async () => {
    const { store } = makeStore({ getEvent: async () => event({ status: "done" }) });
    const report = await postMilestoneEvents(["ev-1"], { store, client: makeClient() });
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "not-actionable:done" }]);
  });

  it("retires an event older than 24 hours to baseline instead of posting a stale figure", async () => {
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const { store, rec } = makeStore({ getEvent: async () => event({ created_at: old }) });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });
    expect(client.calls).toBe(0);
    expect(rec.eventPatches).toEqual([{ id: "ev-1", status: "baseline", error: "expired unposted" }]);
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "expired" }]);
  });

  it("skips a muted entity, and looks the mute up by the RULE's kind, not the event's", async () => {
    // podcast.new_nomination is a PODCAST rule written pair-typed so the post can
    // name the guest. Keyed on event.entity_type ('nomination') a podcast-page
    // mute would silently miss it.
    const { store, rec } = makeStore({
      getEvent: async () =>
        event({ rule_key: "podcast.new_nomination", entity_type: "nomination", threshold: 5 }),
      getRule: async () => rule({ rule_key: "podcast.new_nomination", entity_type: "podcast" }),
      getOverride: async () => ({ template_override: null, muted: true }),
    });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(client.calls).toBe(0);
    expect(rec.eventPatches).toEqual([
      { id: "ev-1", status: "done", error: "skipped: muted", done_at: expect.any(String) },
    ]);
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "muted" }]);
  });

  it("asks for the mute with the rule's kind and the event's ids", async () => {
    const { store, rec } = makeStore({
      getEvent: async () =>
        event({ rule_key: "podcast.new_nomination", entity_type: "nomination", threshold: 5 }),
      getRule: async () => rule({ rule_key: "podcast.new_nomination", entity_type: "podcast" }),
    });
    await postMilestoneEvents(["ev-1"], { store, client: makeClient() });
    expect(rec.overrideLookups[0]).toEqual({
      ruleKey: "podcast.new_nomination",
      kind: "podcast",
      podcastId: "pod-1",
      profileId: null,
    });
  });
});

describe("podcast.leaderboard is recomputed at post time", () => {
  const board = ["a", "b", "c"];
  const leaderboardEvent = (setHash: string) =>
    event({
      id: "ev-lb",
      rule_key: "podcast.leaderboard",
      entity_type: "podcast",
      profile_id: null,
      threshold: null,
      set_hash: setHash,
    });
  const leaderboardRule = rule({ rule_key: "podcast.leaderboard", entity_type: "podcast", ladder: null, cadence: "week" });

  it("posts the board when it still matches the hash detection recorded", async () => {
    const { store, rec } = makeStore({
      getEvent: async () => leaderboardEvent(leaderboardSetHash(board)),
      getRule: async () => leaderboardRule,
      getTopThree: async () => ({ ids: board, names: ["Naval", "Saylor", "Lex"] }),
    });
    const client = makeClient();
    await postMilestoneEvents(["ev-lb"], { store, client });
    expect(client.calls).toBe(1);
    expect(String(rec.posts[0].content)).toContain("1. Naval, 2. Saylor, 3. Lex");
  });

  it("skips when the board moved between detection and posting", async () => {
    const { store, rec } = makeStore({
      getEvent: async () => leaderboardEvent(leaderboardSetHash(board)),
      getRule: async () => leaderboardRule,
      getTopThree: async () => ({ ids: ["b", "a", "c"], names: ["Saylor", "Naval", "Lex"] }),
    });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-lb"], { store, client });

    expect(client.calls).toBe(0);
    expect(rec.posts).toHaveLength(0);
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-lb", status: "done" });
    expect(String(rec.eventPatches[0].error)).toMatch(/leaderboard/i);
    expect(report.skipped).toEqual([{ eventId: "ev-lb", reason: "stale-leaderboard" }]);
  });

  it("skips when the board can no longer be computed at all", async () => {
    const { store } = makeStore({
      getEvent: async () => leaderboardEvent(leaderboardSetHash(board)),
      getRule: async () => leaderboardRule,
      getTopThree: async () => null,
    });
    const report = await postMilestoneEvents(["ev-lb"], { store, client: makeClient() });
    expect(report.skipped).toEqual([{ eventId: "ev-lb", reason: "stale-leaderboard" }]);
  });
});

describe("momentum decay", () => {
  const momentumEvent = (threshold: number) =>
    event({ id: "ev-m", rule_key: "podcast.momentum", entity_type: "podcast", profile_id: null, threshold });
  const momentumRule = rule({ rule_key: "podcast.momentum", entity_type: "podcast", ladder: [25, 50, 100] });

  it("refuses a rung lower than one already posted for the same entity this week", async () => {
    // 50 posted, the count decays to 30, and the DB mints a fresh key for 25.
    // Posting it would announce a smaller number as news.
    const { store, rec } = makeStore({
      getEvent: async () => momentumEvent(25),
      getRule: async () => momentumRule,
      maxSentThreshold: async () => 50,
    });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-m"], { store, client });

    expect(client.calls).toBe(0);
    expect(rec.posts).toHaveLength(0);
    expect(rec.eventPatches).toEqual([
      { id: "ev-m", status: "done", error: "superseded", done_at: expect.any(String) },
    ]);
    expect(report.skipped).toEqual([{ eventId: "ev-m", reason: "superseded" }]);
  });

  it("posts a HIGHER rung: passing 100 after 50 is real news", async () => {
    const { store } = makeStore({
      getEvent: async () => momentumEvent(100),
      getRule: async () => momentumRule,
      maxSentThreshold: async () => 50,
    });
    const client = makeClient();
    await postMilestoneEvents(["ev-m"], { store, client });
    expect(client.calls).toBe(1);
  });

  it("posts the same rung again a week later, since nothing was sent inside the window", async () => {
    const { store } = makeStore({
      getEvent: async () => momentumEvent(50),
      getRule: async () => momentumRule,
      maxSentThreshold: async () => null,
    });
    const client = makeClient();
    await postMilestoneEvents(["ev-m"], { store, client });
    expect(client.calls).toBe(1);
  });

  it("leaves ladder rules alone: a vote total never decays", async () => {
    const checked: string[] = [];
    const { store } = makeStore({ maxSentThreshold: async (key) => { checked.push(key); return 1000; } });
    const client = makeClient();
    await postMilestoneEvents(["ev-1"], { store, client });
    expect(checked).toEqual([]);
    expect(client.calls).toBe(1);
  });
});

describe("test mode never touches the network", () => {
  it("records a test_mode post and marks the event done", async () => {
    const { store, rec } = makeStore({
      getTweetConfig: async () => ({ enabled: true, test_mode: true, x_posting_enabled: true }),
    });
    const client = makeClient({
      createTweet: async () => {
        throw new Error("the client must never be called in test mode");
      },
    });
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(rec.posts[0]).toMatchObject({ is_test: true });
    expect(rec.postPatches).toEqual([{ id: "post-1", status: "test_mode" }]);
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-1", status: "done" });
    expect(report.testMode).toEqual([{ eventId: "ev-1", postId: "post-1" }]);
  });
});

describe("failure BEFORE the request is issued", () => {
  it("a render failure fails the event with a retry, and writes no post row", async () => {
    const { store, rec } = makeStore({ getPodcast: async () => null });
    const report = await postMilestoneEvents(["ev-1"], { store, client: makeClient() });

    expect(rec.posts).toHaveLength(0);
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-1", status: "pending", attempts: 1 });
    expect(report.failed[0]).toMatchObject({ eventId: "ev-1", willRetry: true });
  });

  it("treats the deploy switch exactly like the DB one: requeued, never ambiguous, no attempt spent", async () => {
    // The two switches are the same fact. The DB one returns the event to
    // `pending` for free; the env one used to spend an attempt, so three sweeps
    // (~15 minutes) with the droplet unarmed burned the cap and marked the event
    // `failed` FOREVER — a milestone lost to a config gap nobody could see.
    const { store, rec } = makeStore();
    const client = makeClient({
      createTweet: async () => {
        throw new PostingDisabledError("X_POSTING_ENABLED is off");
      },
    });
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    // The post row is `failed` and NOT `ambiguous`: nothing was sent, and only a
    // `failed` prior lets the re-entry guard try the event again.
    expect(rec.postPatches[0]).toMatchObject({ id: "post-1", status: "failed" });
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-1", status: "pending", claimed_at: null });
    expect(rec.eventPatches[0]).not.toHaveProperty("attempts");
    expect(report.ambiguous).toHaveLength(0);
    expect(report.failed).toHaveLength(0);
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "posting-disabled-env" }]);
  });

  it("never reaches the attempts cap while the deploy switch is off", async () => {
    const { store, rec } = makeStore({ getEvent: async () => event({ attempts: MAX_ATTEMPTS - 1 }) });
    const client = makeClient({
      createTweet: async () => {
        throw new PostingDisabledError("still off");
      },
    });
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(rec.eventPatches[0]).toMatchObject({ status: "pending" });
    expect(report.failed).toHaveLength(0);
  });

  it("a request abandoned before sending is failed and retryable", async () => {
    const { store, rec } = makeStore();
    const client = makeClient({
      createTweet: async () => {
        throw new XRequestNotSentError("abandoned before sending");
      },
    });
    await postMilestoneEvents(["ev-1"], { store, client });
    expect(rec.postPatches[0]).toMatchObject({ status: "failed" });
    expect(rec.eventPatches[0]).toMatchObject({ status: "pending" });
  });

  it("gives up at the attempts cap instead of retrying forever", async () => {
    const { store, rec } = makeStore({ getEvent: async () => event({ attempts: MAX_ATTEMPTS - 1 }) });
    const client = makeClient({
      createTweet: async () => {
        throw new XRequestNotSentError("still not sent");
      },
    });
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(rec.eventPatches[0]).toMatchObject({ status: "failed", attempts: MAX_ATTEMPTS });
    expect(report.failed[0].willRetry).toBe(false);
  });

  it("counts the attempts reclaim_stale_claims already recorded", async () => {
    // A reclaim bumps attempts without failing anything, deliberately: the
    // outcome was unknown. Giving up is the poster's call, over the same counter.
    const { store, rec } = makeStore({ getEvent: async () => event({ attempts: 1 }) });
    const client = makeClient({
      createTweet: async () => {
        throw new XRequestNotSentError("nope");
      },
    });
    await postMilestoneEvents(["ev-1"], { store, client });
    expect(rec.eventPatches[0]).toMatchObject({ status: "pending", attempts: 2 });
  });
});

describe("failure AFTER the request is issued", () => {
  it("records ambiguous and closes the event: the post may be live, so it is never retried", async () => {
    const { store, rec } = makeStore();
    const client = makeClient({
      createTweet: async () => {
        throw new XIndeterminateError("request issued, no answer: socket hang up");
      },
    });
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(rec.postPatches[0]).toMatchObject({ id: "post-1", status: "ambiguous" });
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-1", status: "done" });
    expect(rec.eventPatches[0].attempts).toBeUndefined();
    expect(report.ambiguous).toHaveLength(1);
    expect(report.failed).toHaveLength(0);
  });

  it("treats an unrecognised error from the send phase as ambiguous, the safe direction", async () => {
    const { store, rec } = makeStore();
    const client = makeClient({
      createTweet: async () => {
        throw new Error("something nobody classified");
      },
    });
    await postMilestoneEvents(["ev-1"], { store, client });
    expect(rec.postPatches[0]).toMatchObject({ status: "ambiguous" });
    expect(rec.eventPatches[0]).toMatchObject({ status: "done" });
  });
});

describe("re-entry after an unresolved attempt", () => {
  // THE DOUBLE-POST PATH THIS GUARDS. A crash between createTweet returning and
  // markPostSent leaves the post row behind while the EVENT still says 'claimed';
  // reclaim_stale_claims() resets it to 'pending' an hour later and the dispatcher
  // re-claims it. The dispatcher never reads milestone_posts, so the poster is the
  // only thing standing between that and the same milestone going out twice.
  const reclaimed = () => event({ status: "pending", attempts: 1 });

  it("refuses an event whose last attempt is ambiguous, and never sends", async () => {
    const { store, rec } = makeStore({
      getEvent: async () => reclaimed(),
      getLatestPostForEvent: async () => ({ id: "post-old", status: "ambiguous", created_at: "2026-08-18T00:00:00Z" }),
    });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(client.calls).toBe(0);
    expect(rec.posts).toHaveLength(0);
    expect(rec.eventPatches[0]).toMatchObject({ id: "ev-1", status: "done" });
    expect(String(rec.eventPatches[0].error)).toContain("post-old");
    expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "prior-attempt-unresolved" }]);
  });

  it.each(["sent", "posting", "test_mode"] as const)(
    "refuses an event whose last attempt is %s",
    async (status) => {
      const { store, rec } = makeStore({
        getEvent: async () => reclaimed(),
        getLatestPostForEvent: async () => ({ id: "post-old", status, created_at: "2026-08-18T00:00:00Z" }),
      });
      const client = makeClient();
      const report = await postMilestoneEvents(["ev-1"], { store, client });

      expect(client.calls).toBe(0);
      expect(rec.posts).toHaveLength(0);
      expect(report.skipped).toEqual([{ eventId: "ev-1", reason: "prior-attempt-unresolved" }]);
    },
  );

  it("proceeds when the last attempt FAILED, which is the one status that means nothing was sent", async () => {
    const { store, rec } = makeStore({
      getEvent: async () => reclaimed(),
      getLatestPostForEvent: async () => ({ id: "post-old", status: "failed", created_at: "2026-08-18T00:00:00Z" }),
    });
    const client = makeClient();
    const report = await postMilestoneEvents(["ev-1"], { store, client });

    expect(client.calls).toBe(1);
    expect(rec.posts).toHaveLength(1);
    expect(report.posted).toHaveLength(1);
  });

  it("proceeds on a first attempt, when no post row exists at all", async () => {
    const { store } = makeStore({ getLatestPostForEvent: async () => null });
    const client = makeClient();
    await postMilestoneEvents(["ev-1"], { store, client });
    expect(client.calls).toBe(1);
  });
});

describe("a batch", () => {
  it("processes every event even when one of them fails", async () => {
    const events: Record<string, MilestoneEventRow> = {
      a: event({ id: "a" }),
      b: event({ id: "b", status: "baseline" }),
      c: event({ id: "c" }),
    };
    const { store, rec } = makeStore({ getEvent: async (id) => events[id] ?? null });
    const client = makeClient();
    const report = await postMilestoneEvents(["a", "b", "c", "missing"], { store, client });

    expect(client.calls).toBe(2);
    expect(report.posted.map((p) => p.eventId)).toEqual(["a", "c"]);
    expect(report.skipped).toEqual([
      { eventId: "b", reason: "not-actionable:baseline" },
      { eventId: "missing", reason: "not-found" },
    ]);
    expect(rec.posts).toHaveLength(2);
  });
});

describe("a manual post", () => {
  const manual = {
    entity: { kind: "podcast" as const, podcastId: "pod-1", profileId: null },
    ruleKey: null,
    text: "A hand written note about JRE.",
    cardUrl: null,
    test: false,
    postedBy: "admin@dlogos.xyz",
  };

  it("sends the admin's text as written and records who sent it", async () => {
    const { store, rec } = makeStore();
    const client = makeClient();
    const report = await postManualMilestone(manual, { store, client });

    expect(rec.posts[0]).toMatchObject({
      event_id: null,
      rule_key: null,
      entity_type: "podcast",
      podcast_id: "pod-1",
      profile_id: null,
      content: manual.text,
      source: "manual",
      posted_by: "admin@dlogos.xyz",
    });
    expect(report.posted).toHaveLength(1);
    expect(rec.eventPatches).toHaveLength(0);
  });

  it("uploads the card first and attaches it", async () => {
    const seen: string[] = [];
    const { store } = makeStore();
    const client = makeClient({
      uploadMediaFromUrl: async (url) => {
        seen.push(url);
        return "media-7";
      },
      createTweet: async (input) => {
        expect(input.mediaIds).toEqual(["media-7"]);
        return { id: "tw-9" };
      },
    });
    await postManualMilestone({ ...manual, cardUrl: "https://cards.dlogos.xyz/a.png" }, { store, client });
    expect(seen).toEqual(["https://cards.dlogos.xyz/a.png"]);
  });

  it("marks a card-upload failure failed, not ambiguous: a media id is not a tweet", async () => {
    // An indeterminate error from the MEDIA endpoint still leaves no tweet, and the
    // reconcile matches tweet text — so ambiguous here would never resolve.
    const { store, rec } = makeStore();
    const client = makeClient({
      uploadMediaFromUrl: async () => {
        throw new XIndeterminateError("request issued, no answer: upload timed out");
      },
      createTweet: async () => {
        throw new Error("the tweet must never be attempted after the card failed");
      },
    });
    const report = await postManualMilestone(
      { ...manual, cardUrl: "https://cards.dlogos.xyz/a.png" },
      { store, client },
    );

    expect(rec.postPatches[0]).toMatchObject({ id: "post-1", status: "failed" });
    expect(report.ambiguous).toHaveLength(0);
    expect(report.failed[0].error).toContain("card upload failed");
  });

  it("refuses over 280 characters before writing anything", async () => {
    const { store, rec } = makeStore();
    const report = await postManualMilestone({ ...manual, text: "x".repeat(281) }, { store, client: makeClient() });
    expect(rec.posts).toHaveLength(0);
    expect(report.failed[0].error).toContain("280");
  });

  it("honours test mode without calling X", async () => {
    const { store, rec } = makeStore();
    const client = makeClient({
      createTweet: async () => {
        throw new Error("must not send");
      },
    });
    const report = await postManualMilestone({ ...manual, test: true }, { store, client });
    expect(rec.posts[0]).toMatchObject({ is_test: true });
    expect(rec.postPatches).toEqual([{ id: "post-1", status: "test_mode" }]);
    expect(report.testMode).toHaveLength(1);
  });

  it("respects the master switch: a kill switch that a composer can bypass is not one", async () => {
    const { store, rec } = makeStore({
      getTweetConfig: async () => ({ enabled: true, test_mode: false, x_posting_enabled: false }),
    });
    const client = makeClient();
    const report = await postManualMilestone(manual, { store, client });
    expect(client.calls).toBe(0);
    expect(rec.postPatches[0]).toMatchObject({ status: "failed" });
    expect(report.failed).toHaveLength(1);
  });
});
