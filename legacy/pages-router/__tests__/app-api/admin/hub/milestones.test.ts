import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/app/api/v2/admin/hub/milestones/handler";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
import { requireAdmin } from "@/lib/api/adminGate";
const mockGate = requireAdmin as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the route (g148).
 *
 * The two load-bearing properties:
 *
 *  1. A PODCAST PAGE SCOPES BY `podcast_id` ALONE. `podcast.new_nomination` is a
 *     podcast rule written pair-typed, so an `entity_type = 'podcast'` filter
 *     would hide it from the page it belongs to — and it would hide it SILENTLY,
 *     as a rule that never seems to have fired.
 *  2. A METRIC THIS ROUTE CANNOT READ STAYS `null`, and its figure tokens go
 *     blank with it. A `0` there is a claim about the page.
 */
describe("/api/v2/admin/hub/milestones", () => {
  const PODCAST_ID = "10000000-0000-4000-8000-000000000001";
  const PROFILE_ID = "20000000-0000-4000-8000-000000000002";

  interface Rec {
    table: string;
    columns?: string;
    eq: Array<[string, unknown]>;
    is: Array<[string, unknown]>;
    inFilters: Array<[string, unknown]>;
    order?: [string, unknown];
    limit?: number;
  }

  type TableData = Record<string, unknown[]>;

  function makeClient(tables: TableData, counts: Record<string, unknown> = {}) {
    const calls: Rec[] = [];
    const from = jest.fn((table: string) => {
      const rec: Rec = { table, eq: [], is: [], inFilters: [] };
      calls.push(rec);
      // The mock APPLIES the recorded order. A route that forgets to ask for one
      // gets the rows in fixture order, which is what lets an ordering test fail
      // for the right reason instead of only asserting that `.order` was called.
      const rows = () => {
        const data = [...(tables[table] ?? [])] as Array<Record<string, unknown>>;
        if (rec.order) {
          const [column, opts] = rec.order;
          const asc = (opts as { ascending?: boolean } | undefined)?.ascending !== false;
          data.sort((a, b) => {
            const av = String(a[column] ?? "");
            const bv = String(b[column] ?? "");
            return asc ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        return { data, error: null };
      };
      const b: Record<string, unknown> = {
        select: (columns: string) => {
          rec.columns = columns;
          return b;
        },
        eq: (c: string, v: unknown) => {
          rec.eq.push([c, v]);
          return b;
        },
        is: (c: string, v: unknown) => {
          rec.is.push([c, v]);
          return b;
        },
        in: (c: string, v: unknown) => {
          rec.inFilters.push([c, v]);
          return b;
        },
        order: (c: string, o: unknown) => {
          rec.order = [c, o];
          return b;
        },
        limit: (n: number) => {
          rec.limit = n;
          return b;
        },
        maybeSingle: async () => ({ data: (tables[table] ?? [])[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(rows()).then(resolve, reject),
      };
      return b;
    });
    const rpc = jest.fn(async () => ({ data: counts, error: null }));
    return { client: { from, rpc }, calls, rpc };
  }

  const table = (calls: Rec[], name: string) => calls.find((c) => c.table === name)!;

  function run(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query,
      url: "/api/v2/admin/hub/milestones",
    });
    return { res, done: handler(req, res) };
  }

  const CONFIG = [{ x_posting_enabled: true, test_mode: false }];

  beforeEach(() => jest.clearAllMocks());

  it("reads nothing when the admin gate refuses", async () => {
    mockGate.mockResolvedValue(null);
    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(res._isEndCalled()).toBe(false);
  });

  it("400s when the refs do not match the kind", async () => {
    const { client } = makeClient({});
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { res, done } = run({ kind: "podcast", profile: PROFILE_ID });
    await done;
    expect(res._getStatusCode()).toBe(400);
    expect(client.from).not.toHaveBeenCalled();
  });

  it("a podcast page scopes by podcast_id ALONE, with no entity_type filter", async () => {
    const { client, calls } = makeClient({ milestone_tweet_config: CONFIG });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(res._getStatusCode()).toBe(200);

    for (const name of ["milestone_events", "milestone_posts", "milestone_entity_overrides"]) {
      const rec = table(calls, name);
      expect(rec.eq).toEqual([["podcast_id", PODCAST_ID]]);
      expect(rec.is).toEqual([]);
      expect(rec.eq.map(([c]) => c)).not.toContain("entity_type");
    }
  });

  it("a speaker page keeps the type filter as podcast_id IS NULL", async () => {
    const { client, calls } = makeClient({ milestone_tweet_config: CONFIG });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { done } = run({ kind: "speaker", profile: PROFILE_ID });
    await done;

    const events = table(calls, "milestone_events");
    expect(events.eq).toEqual([["profile_id", PROFILE_ID]]);
    expect(events.is).toEqual([["podcast_id", null]]);
  });

  /**
   * RESTATED, not relaxed: `failed` joined the read deliberately (it is terminal
   * history and had no admin surface at all). What must stay out is the IN-FLIGHT
   * pair — a `pending` or `claimed` event has not fired yet, and drawing its rung
   * would report a milestone as reached because it is merely queued.
   */
  it("counts settled events as fired, and never the in-flight ones", async () => {
    const { client, calls } = makeClient({ milestone_tweet_config: CONFIG });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;

    const [[column, statuses]] = table(calls, "milestone_events").inFilters as Array<[string, string[]]>;
    expect(column).toBe("status");
    expect([...statuses].sort()).toEqual(["baseline", "done", "failed"]);
    expect(statuses).not.toContain("pending");
    expect(statuses).not.toContain("claimed");
  });

  it("puts the rpc's counts on the rules that have that metric, and null on the rest", async () => {
    const { client } = makeClient(
      {
        milestone_tweet_config: CONFIG,
        milestone_rules: [{ rule_key: "podcast.votes", enabled: true, ladder: [5, 10, 50], cadence: null }],
        podcasts: [{ name: "The Joe Rogan Experience", slug: "jre" }],
      },
      { votes: 12, votes_7d: 4, nominations: 3 },
    );
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, unknown>>;
    const byKey = (k: string) => rules.find((r) => r.ruleKey === k)!;

    expect(byKey("podcast.votes").current).toBe(12);
    expect(byKey("podcast.votes").ladder).toEqual([5, 10, 50]);
    expect(byKey("podcast.votes").nextAt).toBe(50);
    expect(byKey("podcast.momentum").current).toBe(4);
    expect(byKey("podcast.nominations").current).toBe(3);
    // A set, not a number; and "a new guest's first votes" is not a level the
    // show sits at. Both stay unknown rather than becoming zero.
    expect(byKey("podcast.leaderboard").current).toBeNull();
    expect(byKey("podcast.new_nomination").current).toBeNull();
  });

  it("blanks the figure tokens of a rule whose metric did not answer", async () => {
    const { client } = makeClient(
      { milestone_tweet_config: CONFIG, podcasts: [{ name: "JRE", slug: "jre" }] },
      { votes: 12 },
    );
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, Record<string, string>>>;
    const leaderboard = rules.find((r) => (r as unknown as { ruleKey: string }).ruleKey === "podcast.leaderboard")!;

    expect(leaderboard.variables.top3).toBe("");
    // The link is NOT a figure: it is known, and blanking it would break the
    // preview of every rule.
    expect(leaderboard.variables.link).toBe("https://dlogos.xyz/podcasts/jre");
    expect(leaderboard.variables.podcast_name).toBe("JRE");
  });

  it("reports a globally disabled rule as muted on the page", async () => {
    const { client } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_rules: [{ rule_key: "podcast.votes", enabled: false, ladder: [5], cadence: null }],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const rules = JSON.parse(res._getData()).data.rules as Array<{ ruleKey: string; muted: boolean }>;
    expect(rules.find((r) => r.ruleKey === "podcast.votes")!.muted).toBe(true);
  });

  it("returns history newest-first, capped, with the tweet URL rebuilt from the id", async () => {
    const { client, calls } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_posts: [
        {
          id: "p1",
          rule_key: "podcast.votes",
          content: "12 votes",
          card_url: null,
          tweet_id: "1234567890123456789",
          status: "sent",
          is_test: false,
          source: "auto",
          posted_by: null,
          created_at: "2026-08-18T10:00:00.000Z",
        },
        {
          id: "p2",
          rule_key: null,
          content: "Composer",
          card_url: "https://cdn/card.jpg",
          tweet_id: null,
          status: "ambiguous",
          is_test: false,
          source: "manual",
          posted_by: "a@dlogos.xyz",
          created_at: "2026-08-17T10:00:00.000Z",
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;

    const posts = table(calls, "milestone_posts");
    expect(posts.order).toEqual(["created_at", { ascending: false }]);
    expect(posts.limit).toBe(50);

    const history = JSON.parse(res._getData()).data.history;
    expect(history[0]).toEqual({
      id: "p1",
      ruleKey: "podcast.votes",
      // A podcast page's history is show-wide, so a row names its own rule.
      ruleLabel: "Votes across nominations",
      content: "12 votes",
      cardUrl: null,
      postedAt: "2026-08-18T10:00:00.000Z",
      status: "sent",
      tweetUrl: "https://x.com/i/web/status/1234567890123456789",
      isTest: false,
      source: "auto",
      postedBy: null,
    });
    expect(history[1].tweetUrl).toBeNull();
    // A composer post has no rule, so it has no label either — not a made-up one.
    expect(history[1].ruleLabel).toBeNull();
  });

  it("maps the worker's in-flight `posting` status instead of casting it", async () => {
    // Every worker post row STARTS as `posting` — the row is written before the
    // call to X — so this is the state a poll during a send returns.
    const { client } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_posts: [
        {
          id: "p1",
          rule_key: null,
          content: "Sending now",
          card_url: null,
          tweet_id: null,
          status: "posting",
          is_test: false,
          source: "manual",
          posted_by: "a@dlogos.xyz",
          created_at: "2026-08-18T10:00:00.000Z",
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(JSON.parse(res._getData()).data.history[0].status).toBe("posting");
  });

  it("degrades a status outside the CHECK to failed and says so, rather than passing it through", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_posts: [
        {
          id: "p1",
          rule_key: null,
          content: "?",
          card_url: null,
          tweet_id: null,
          status: "schema_moved",
          is_test: false,
          source: "auto",
          posted_by: null,
          created_at: "2026-08-18T10:00:00.000Z",
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    expect(JSON.parse(res._getData()).data.history[0].status).toBe("failed");
    expect(spy).toHaveBeenCalledWith(expect.stringContaining("unknown milestone_posts.status"));
    spy.mockRestore();
  });

  // podcast.new_nomination is a PODCAST rule whose events are written pair-typed
  // (entity_type = 'nomination', both ids). This is the behaviour the
  // podcast_id-alone scope exists for; without it the rule reads as one that has
  // never fired.
  it("surfaces a pair-typed podcast.new_nomination event on the podcast page", async () => {
    const { client } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_events: [
        {
          rule_key: "podcast.new_nomination",
          threshold: 5,
          created_at: "2026-08-15T09:00:00.000Z",
          status: "done",
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, unknown>>;
    const rule = rules.find((r) => r.ruleKey === "podcast.new_nomination")!;
    expect(rule.firedAt).toBe(5);
    expect(rule.firedOn).toBe("2026-08-15T09:00:00.000Z");
  });

  /**
   * The poster closes an event DONE with a reason when it declines to send it —
   * the re-entry guard writes "prior attempt unresolved: post <id> is ambiguous".
   * The rung is recorded either way, so a view that dropped the note would show
   * "Fired at 300" for a milestone nobody can prove ever posted.
   */
  it("carries the poster's note on the rung it was recorded against", async () => {
    const { client } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_events: [
        { rule_key: "podcast.votes", threshold: 5, created_at: "2026-08-15T09:00:00.000Z", status: "done", error: null },
        {
          rule_key: "podcast.votes",
          threshold: 10,
          created_at: "2026-08-16T09:00:00.000Z",
          status: "done",
          error: "prior attempt unresolved: post 9f2 is ambiguous",
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, unknown>>;
    const votes = rules.find((r) => r.ruleKey === "podcast.votes")!;
    expect(votes.firedAt).toBe(10);
    expect(votes.firedNote).toBe("prior attempt unresolved: post 9f2 is ambiguous");
    // An ordinary rung carries none, so the note cannot read as decoration.
    expect(rules.find((r) => r.ruleKey === "podcast.nominations")!.firedNote).toBeNull();
  });

  /**
   * A `failed` event is the poster giving up: three attempts spent, nothing will
   * retry it, and NOTHING ELSE SHOWS IT. It was excluded from this read, so a
   * milestone that never posted looked exactly like one that never fired —
   * invisible on the hub, invisible in the post log (there may be no post row at
   * all), invisible everywhere an admin looks.
   */
  it("surfaces a failed event, labelled as terminal, with the poster's error", async () => {
    const { client, calls } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_events: [
        {
          rule_key: "podcast.votes",
          threshold: 10,
          created_at: "2026-08-16T09:00:00.000Z",
          status: "failed",
          error: "no milestone_rules row for podcast.votes",
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;

    const events = calls.find((c) => c.table === "milestone_events")!;
    expect(events.inFilters).toEqual([["status", ["done", "baseline", "failed"]]]);
    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, unknown>>;
    const votes = rules.find((r) => r.ruleKey === "podcast.votes")!;
    expect(votes.firedAt).toBe(10);
    // The label says it is over. A bare error beside a rung reads like the
    // retryable notes the same field carries for an unresolved attempt.
    expect(votes.firedNote).toBe("Failed, will not retry. no milestone_rules row for podcast.votes");
  });

  /**
   * MOMENTUM RE-FIRES WEEKLY, so one threshold accumulates several `done` rows —
   * "50 votes this week" is a fresh fact each week it holds. An unordered read
   * takes whichever row the DB happened to return first, which on a rule running
   * since spring is a months-old date under a note about an attempt long since
   * resolved. Newest-first is what makes `firedOn` mean "the last time this
   * fired".
   */
  it("takes the note and date from the NEWEST row when a rung has fired more than once", async () => {
    const { client, calls } = makeClient({
      milestone_tweet_config: CONFIG,
      milestone_events: [
        {
          rule_key: "podcast.momentum",
          threshold: 25,
          created_at: "2026-06-01T09:00:00.000Z",
          status: "done",
          error: "prior attempt unresolved: post 001 is ambiguous",
        },
        {
          rule_key: "podcast.momentum",
          threshold: 25,
          created_at: "2026-08-17T09:00:00.000Z",
          status: "done",
          error: null,
        },
      ],
    });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

    const { res, done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    const rules = JSON.parse(res._getData()).data.rules as Array<Record<string, unknown>>;
    const momentum = rules.find((r) => r.ruleKey === "podcast.momentum")!;
    expect(momentum.firedOn).toBe("2026-08-17T09:00:00.000Z");
    expect(momentum.firedNote).toBeNull();
    expect(table(calls, "milestone_events").order).toEqual(["created_at", { ascending: false }]);
  });

  it("reads the switch off the config row, and treats an absent row as test mode", async () => {
    const withRow = makeClient({ milestone_tweet_config: [{ x_posting_enabled: true, test_mode: false }] });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: withRow.client });
    const first = run({ kind: "podcast", podcast: PODCAST_ID });
    await first.done;
    expect(JSON.parse(first.res._getData()).data.config).toEqual({ enabled: true, testMode: false });

    const noRow = makeClient({});
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: noRow.client });
    const second = run({ kind: "podcast", podcast: PODCAST_ID });
    await second.done;
    expect(JSON.parse(second.res._getData()).data.config).toEqual({ enabled: false, testMode: true });
  });

  describe("the top-question metric", () => {
    const question = (n: number) => ({ id: `t${n}` });

    it("counts the most-upvoted question", async () => {
      const { client } = makeClient({
        milestone_tweet_config: CONFIG,
        topics: [question(1), question(2)],
        topic_votes: [{ topic_id: "t1" }, { topic_id: "t2" }, { topic_id: "t2" }, { topic_id: "t2" }],
        podcasts: [{ name: "JRE", slug: "jre" }],
        profiles: [{ first_name: "Michael", last_name: "Saylor", username: null, slug: "saylor", x_handle: "@saylor" }],
      });
      mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

      const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await done;
      const rules = JSON.parse(res._getData()).data.rules as Array<{ ruleKey: string; current: number | null }>;
      expect(rules.find((r) => r.ruleKey === "nomination.top_question")!.current).toBe(3);
    });

    // Past the budget the question list is truncated and the most-upvoted one is
    // as likely to be outside it as in. Unknown beats understated: an understated
    // maximum draws a rung the nomination has already passed.
    it("reports unknown rather than understating when the question list truncates", async () => {
      const topics = Array.from({ length: 201 }, (_, i) => question(i));
      const { client } = makeClient({
        milestone_tweet_config: CONFIG,
        topics,
        topic_votes: [{ topic_id: "t0" }],
        podcasts: [{ name: "JRE", slug: "jre" }],
        profiles: [{ first_name: "Michael", last_name: "Saylor", username: null, slug: "saylor", x_handle: "@saylor" }],
      });
      mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

      const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await done;
      const rules = JSON.parse(res._getData()).data.rules as Array<{
        ruleKey: string;
        current: number | null;
        variables: Record<string, string>;
      }>;
      const rule = rules.find((r) => r.ruleKey === "nomination.top_question")!;
      expect(rule.current).toBeNull();
      // And the figure token goes blank with it, so nothing renders a count.
      expect(rule.variables.vote_count).toBe("");
    });

    it("reports zero when the nomination genuinely has no questions", async () => {
      const { client } = makeClient({
        milestone_tweet_config: CONFIG,
        podcasts: [{ name: "JRE", slug: "jre" }],
        profiles: [{ first_name: "Michael", last_name: "Saylor", username: null, slug: "saylor", x_handle: "@saylor" }],
      });
      mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });

      const { res, done } = run({ kind: "nomination", podcast: PODCAST_ID, profile: PROFILE_ID });
      await done;
      const rules = JSON.parse(res._getData()).data.rules as Array<{ ruleKey: string; current: number | null }>;
      expect(rules.find((r) => r.ruleKey === "nomination.top_question")!.current).toBe(0);
    });
  });

  it("never queues anything: it reads and does not touch the pending backlog", async () => {
    const { client, calls } = makeClient({ milestone_tweet_config: CONFIG });
    mockGate.mockResolvedValue({ adminEmail: "a@dlogos.xyz", serviceClient: client });
    const { done } = run({ kind: "podcast", podcast: PODCAST_ID });
    await done;
    // Every recorded call is a select; nothing dispatches, claims or updates.
    expect(calls.every((c) => typeof c.columns === "string")).toBe(true);
  });
});
