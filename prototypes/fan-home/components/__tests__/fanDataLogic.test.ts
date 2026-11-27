import {
  USER_ACTIVITY_TYPE_NOMINATION_SHARE,
  USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
  USER_ACTIVITY_TYPE_TOPIC_CREATION,
  USER_ACTIVITY_TYPE_TOPIC_UPVOTE,
} from "@/constants";
import {
  buildCampaigns,
  nomineeKey,
  stepsByCampaign,
  timeAgo,
  updatesForCampaigns,
  type ActivityInput,
  type BoardRow,
  type FavoriteInput,
  type GlobalActivityInput,
  stepDatesByCampaign,
} from "../fanDataLogic";
import { buildNextActions, engagementTotals } from "../fanLogic";

const favorite = (over: Partial<FavoriteInput> = {}): FavoriteInput => ({
  podcast_id: "pod-1",
  nominee_profile_id: "nom-1",
  podcast: { name: "The Show", slug: "the-show", image_url: null },
  nominee: { first_name: "Ada", last_name: "Lovelace", username: "ada", slug: "ada", x_handle: "@ada" },
  ...over,
});

const boards = (rows: BoardRow[] = [{ nominee_profile_id: "nom-1", votes_count: 120 }]) =>
  new Map<string, BoardRow[]>([["pod-1", rows]]);

describe("nomineeKey", () => {
  it("prefers the handle and normalises the @ and case so both endpoints agree", () => {
    expect(nomineeKey({ x_handle: "@Ada" })).toBe(nomineeKey({ x_handle: "ada" }));
  });

  it("falls back to username so an X-less nominee still matches", () => {
    expect(nomineeKey({ username: "Ada", x_handle: null })).toBe("u:ada");
  });

  it("is null when there is nothing to match on, rather than a key that collides", () => {
    expect(nomineeKey({})).toBeNull();
    expect(nomineeKey(null)).toBeNull();
  });
});

describe("stepsByCampaign", () => {
  const rows: ActivityInput[] = [
    { activity_type: USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE, podcast_slug: "the-show", nominee: { x_handle: "@ada" } },
    { activity_type: USER_ACTIVITY_TYPE_TOPIC_CREATION, podcast_slug: "the-show", nominee: { x_handle: "@ada" } },
    { activity_type: USER_ACTIVITY_TYPE_NOMINATION_SHARE, podcast_slug: "other", nominee: { x_handle: "@bob" } },
  ];

  it("maps each activity type onto its checklist step, keyed by podcast + nominee", () => {
    const map = stepsByCampaign(rows);
    expect(Array.from(map.get("the-show|h:ada") ?? [])).toEqual(["voted", "topic"]);
    expect(Array.from(map.get("other|h:bob") ?? [])).toEqual(["shared"]);
  });

  it("ignores activity types that are not checklist steps", () => {
    const map = stepsByCampaign([
      { activity_type: USER_ACTIVITY_TYPE_TOPIC_UPVOTE, podcast_slug: "the-show", nominee: { x_handle: "@ada" } },
    ]);
    expect(map.size).toBe(0);
  });
});

describe("buildCampaigns", () => {
  it("reads the real vote count off the podcast board, matched by profile id", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), true);
    expect(c.votes).toBe(120);
    expect(c.votesKnown).toBe(true);
    expect(c.href).toBe("/podcasts/the-show/guests/ada");
  });

  /**
   * The count, after the card redesign's (f)-1. The per-podcast board is a
   * show's TOP 100, so a nominee below that line came back with no row at all
   * and the card had nothing to say about the demand it exists to show. The
   * whole-history batch answers for every pair, so it wins.
   */
  describe("the vote count", () => {
    const counts = (n: number) => new Map([["pod-1:nom-1", n]]);

    it("prefers the batch read over the board row", () => {
      const [c] = buildCampaigns(
        [favorite()],
        boards(),
        new Map(),
        true,
        null,
        null,
        null,
        null,
        null,
        counts(1033),
      );
      expect(c.votes).toBe(1033);
      expect(c.votesKnown).toBe(true);
    });

    it("falls back to the board while the batch has not answered", () => {
      const [c] = buildCampaigns([favorite()], boards(), new Map(), true, null, null, null, null, null, null);
      expect(c.votes).toBe(120);
      expect(c.votesKnown).toBe(true);
    });

    it("resolves a nominee the board never returned — the whole point of the batch", () => {
      const [c] = buildCampaigns(
        [favorite()],
        // The show's top 100 does not include this nominee.
        new Map<string, BoardRow[]>([["pod-1", [{ nominee_profile_id: "someone-else", votes_count: 9000 }]]]),
        new Map(),
        true,
        null,
        null,
        null,
        null,
        null,
        counts(37),
      );
      expect(c.votes).toBe(37);
      expect(c.votesKnown).toBe(true);
    });

    /*
     * UNKNOWN IS NOT ZERO. 0 says "nobody wants this" about a nomination this
     * fan chose to back; a read that has not answered says nothing. The flag is
     * what lets the card shimmer instead of printing a number nobody gave it.
     */
    it("reports the count as UNKNOWN when neither source resolved it", () => {
      const [c] = buildCampaigns(
        [favorite()],
        new Map<string, BoardRow[]>([["pod-1", []]]),
        new Map(),
        true,
      );
      expect(c.votesKnown).toBe(false);
    });

    it("keeps a real zero known — a board row saying 0 is an answer", () => {
      const [c] = buildCampaigns(
        [favorite()],
        boards([{ nominee_profile_id: "nom-1", votes_count: 0 }]),
        new Map(),
        true,
      );
      expect(c.votes).toBe(0);
      expect(c.votesKnown).toBe(true);
    });
  });

  it("links slug-first, so an X-less nominee still gets a real page", () => {
    const [c] = buildCampaigns(
      [favorite({ nominee: { first_name: "Xless", username: "xless", slug: "xless-person", x_handle: null } })],
      boards([{ nominee_profile_id: "nom-1", votes_count: 4 }]),
      new Map(),
      true,
    );
    expect(c.href).toBe("/podcasts/the-show/guests/xless-person");
  });

  it("drops a row it cannot link rather than rendering a dead card", () => {
    expect(buildCampaigns([favorite({ podcast: null })], boards(), new Map(), true)).toHaveLength(0);
    expect(buildCampaigns([favorite({ nominee: null })], boards(), new Map(), true)).toHaveLength(0);
  });

  // The honesty rule this whole file exists for: a truncated activity feed must
  // never be reported as "you have not done this".
  it("reports steps UNKNOWN when the feed was truncated and nothing matched", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), false);
    expect(c.stepsKnown).toBe(false);
  });

  it("reports steps KNOWN when the feed was truncated but this campaign matched", () => {
    const steps = stepsByCampaign([
      { activity_type: USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE, podcast_slug: "the-show", nominee: { x_handle: "@ada" } },
    ]);
    const [c] = buildCampaigns([favorite()], boards(), steps, false);
    expect(c.stepsKnown).toBe(true);
    expect(c.steps.voted).toBe(true);
  });

  it("reports steps KNOWN once the whole feed was read, even with no match", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), true);
    expect(c.stepsKnown).toBe(true);
    expect(c.steps).toEqual({
      voted: false,
      commented: false,
      topic: false,
      shared: false,
      boosted: false,
      // False for everyone while saving is off (P6a U7). `pledgeStandsNow` has
      // nothing to stand on, so the step reads as an invitation rather than as a
      // claim the fan failed to do something.
      pledged: false,
    });
  });

  it("leaves the weekly figure undefined when the board does not report one", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), true);
    expect(c.votesThisWeek).toBeUndefined();
  });
});

describe("action dates", () => {
  // The drill-downs show WHEN each action happened (Ankit, round 3). A date is
  // an enhancement: a step is still done when the feed carried no timestamp,
  // and an absent date renders as nothing rather than as a guess.
  const rows = [
    {
      activity_type: USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
      podcast_slug: "the-show",
      nominee: { x_handle: "@ada" },
      created_at: "2026-03-02T10:00:00Z",
    },
    {
      activity_type: USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
      podcast_slug: "the-show",
      nominee: { x_handle: "@ada" },
      created_at: "2026-01-05T10:00:00Z",
    },
  ];

  it("keeps the EARLIEST date per step", () => {
    const dates = stepDatesByCampaign(rows);
    const [c] = buildCampaigns([favorite()], boards(), new Map(), true, null, null, dates);
    expect(c.votedOn).toBe("2026-01-05T10:00:00Z");
    expect(c.stepDates?.voted).toBe("2026-01-05T10:00:00Z");
  });

  it("ignores rows with no timestamp rather than inventing one", () => {
    const dates = stepDatesByCampaign([
      {
        activity_type: USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
        podcast_slug: "the-show",
        nominee: { x_handle: "@ada" },
      },
    ]);
    const [c] = buildCampaigns([favorite()], boards(), new Map(), true, null, null, dates);
    expect(c.votedOn).toBeNull();
    expect(c.stepDates?.voted).toBeUndefined();
  });

  it("takes the boost date from the boost read, which the feed never sees", () => {
    const [seed] = buildCampaigns([favorite()], boards(), new Map(), true);
    const boostDates = new Map([[seed.id, "2026-05-09T00:00:00Z"]]);
    const [c] = buildCampaigns(
      [favorite()],
      boards(),
      new Map(),
      true,
      null,
      new Set([seed.id]),
      null,
      boostDates,
    );
    expect(c.steps.boosted).toBe(true);
    expect(c.stepDates?.boosted).toBe("2026-05-09T00:00:00Z");
  });
});

describe("the authoritative reads beat the paginated feed", () => {
  // This is the whole point of batch-vote-status and nomination-boosts/mine.
  // Before them, a fan with more campaigns than the 10-row feed page could
  // cover saw "Cast your vote" on nominations they had plainly voted for.
  const id = () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), false);
    return c.id;
  };

  it("marks a campaign voted from the batch read even when the feed saw nothing", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), false, new Set([id()]));
    expect(c.steps.voted).toBe(true);
  });

  it("marks a campaign NOT voted from the batch read, which the feed could never assert", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), false, new Set());
    expect(c.steps.voted).toBe(false);
  });

  it("marks a campaign boosted from the boost read", () => {
    const [c] = buildCampaigns([favorite()], boards(), new Map(), false, null, new Set([id()]));
    expect(c.steps.boosted).toBe(true);
  });

  it("falls back to the feed when a read has not answered", () => {
    const steps = stepsByCampaign([
      {
        activity_type: USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
        podcast_slug: "the-show",
        nominee: { x_handle: "@ada" },
      },
    ]);
    const [c] = buildCampaigns([favorite()], boards(), steps, false, null, null);
    expect(c.steps.voted).toBe(true);
  });

  it("counts votes and boosts in the rail even for an unresolved feed", () => {
    const campaigns = buildCampaigns(
      [favorite()],
      boards(),
      new Map(),
      false,
      new Set([id()]),
      new Set([id()]),
    );
    const totals = engagementTotals(campaigns);
    expect(totals.votes).toBe(1);
    expect(totals.boosts).toBe(1);
    // The feed-derived three stay at zero: unresolved is not "not done".
    expect(totals.comments).toBe(0);
    expect(totals.topics).toBe(0);
    expect(totals.shares).toBe(0);
  });
});

describe("unknown steps never become claims about the fan", () => {
  const unknown = buildCampaigns([favorite()], boards(), new Map(), false);

  // The invariant, stated precisely: an unreadable history is never USED to
  // pick a move. Such a campaign may only be offered Ask or Boost, whose
  // doneness has no per-user read for anyone — so no guess is being made.
  // Offering "Say why it matters" here would be guessing they had not.
  it("never picks a move from an unreadable history", () => {
    const rows = buildNextActions(unknown, []);
    expect(rows).toHaveLength(1);
    expect(["Ask", "Boost"]).toContain(rows[0].chip);
    expect(rows[0].label).not.toMatch(/Say why it matters|Suggest a topic|Rally more friends/);
  });

  it("counts nothing for it in the masthead rail", () => {
    expect(engagementTotals(unknown)).toEqual({
      votes: 0,
      comments: 0,
      shares: 0,
      topics: 0,
      boosts: 0,
      pledges: 0,
    });
  });
});

describe("updatesForCampaigns", () => {
  const campaigns = buildCampaigns([favorite()], boards(), new Map(), true);
  const now = Date.parse("2026-08-09T12:00:00Z");

  const row = (over: Partial<GlobalActivityInput> = {}): GlobalActivityInput => ({
    id: "a1",
    type: "vote",
    actor: { name: "Grace Hopper" },
    target_handle: "@ada",
    podcast_slug: "the-show",
    created_at: "2026-08-09T11:00:00Z",
    ...over,
  });

  it("keeps only rows landing on a campaign the fan actually backs", () => {
    const out = updatesForCampaigns([row(), row({ id: "a2", target_handle: "@someone-else" })], campaigns, now);
    expect(out.map((u) => u.id)).toEqual(["a1"]);
    expect(out[0].campaignId).toBe(campaigns[0].id);
  });

  it("returns nothing when the fan's campaigns are quiet, so the panel can hide", () => {
    expect(updatesForCampaigns([row({ podcast_slug: "another-show" })], campaigns, now)).toHaveLength(0);
  });

  it("skips rows with nothing to match on rather than guessing", () => {
    expect(updatesForCampaigns([row({ target_handle: null })], campaigns, now)).toHaveLength(0);
  });
});

describe("timeAgo", () => {
  const now = Date.parse("2026-08-09T12:00:00Z");

  it("reads against the supplied clock, never a hidden Date.now()", () => {
    expect(timeAgo("2026-08-09T11:00:00Z", now)).toBe("1h");
    expect(timeAgo("2026-08-09T11:58:00Z", now)).toBe("2m");
    expect(timeAgo("2026-08-07T12:00:00Z", now)).toBe("2d");
  });

  it("degrades to a word rather than NaN on an unparseable stamp", () => {
    expect(timeAgo("not a date", now)).toBe("recently");
  });
});
