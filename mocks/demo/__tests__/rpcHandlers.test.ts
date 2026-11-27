// Shape tests for the phase-3 rpc handlers against the real demo fixtures -
// the same data the app serves, so these double as fixture sanity checks.
import { DemoStore } from "../store";
import { FIXTURES } from "../fixtures";
import { IDS } from "../fixtures/ids";
import { RPC_HANDLERS } from "../supabase/rpcs/registry";

function seeded(): DemoStore {
  const store = new DemoStore();
  store.seed(FIXTURES);
  return store;
}

const call = (name: string, args: Record<string, unknown>) => {
  const h = RPC_HANDLERS[name];
  if (!h) throw new Error(`missing handler ${name}`);
  return h(seeded(), args);
};

describe("get_podcast_nomination_votes", () => {
  it("single-nominee variant: one row, nominee identity, votes with public voters", () => {
    const rows = call("get_podcast_nomination_votes", {
      p_podcast_id: IDS.podcastJre,
      p_nominee_profile_id: IDS.profCarmack,
      p_group_by_voter: false,
      p_include_votes_voter: true,
    }) as Array<Record<string, any>>;
    expect(rows).toHaveLength(1);
    const nom = rows[0];
    expect(nom.votes_count).toBe(12);
    expect(nom.nominee.first_name).toBe("John");
    expect(nom.slug).toBe("john-carmack-d3a001");
    expect(nom.first_vote_at).toBe("2026-07-08T14:12:00Z");
    // newest first, private rows carry no voter identity or comment
    expect(nom.votes[0].created_at).toBe("2026-08-01T09:10:00Z");
    const privateVote = nom.votes.find((v: any) => v.comment === null && !v.voter);
    expect(privateVote).toBeTruthy();
  });

  it("per-podcast variant: both JRE nominees sorted by votes", () => {
    const rows = call("get_podcast_nomination_votes", {
      p_podcast_id: IDS.podcastJre,
      p_nominations_per_page: 15,
      p_include_podcast: false,
      p_include_votes: false,
    }) as Array<Record<string, any>>;
    expect(rows).toHaveLength(2);
    expect(rows[0].nominee.last_name).toBe("Carmack");
    expect(rows[1].nominee.last_name).toBe("Altman");
    expect(rows[0].votes).toBeUndefined();
  });

  it("cross-podcast variant: groups by podcast and embeds podcast objects", () => {
    const rows = call("get_podcast_nomination_votes", {
      p_x_handle: "@id_aa_carmack",
      p_group_by_podcast: true,
      p_include_podcast: true,
      p_include_nominee: false,
      p_include_votes: false,
    }) as Array<Record<string, any>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].podcast.slug).toBe("the-joe-rogan-experience");
    expect(rows[0].nominee).toBeUndefined();
  });

  it("x_handle filter is case/@ insensitive", () => {
    const rows = call("get_podcast_nomination_votes", {
      p_podcast_id: IDS.podcastJre,
      p_x_handle: "ID_AA_Carmack",
    }) as Array<Record<string, any>>;
    expect(rows).toHaveLength(1);
  });
});

describe("get_topics_with_stats", () => {
  it("statements for Carmack sorted most_upvoted with live counts", () => {
    const rows = call("get_topics_with_stats", {
      p_podcast_id: IDS.podcastJre,
      p_speaker_profile_id: IDS.profCarmack,
      p_type: "statement",
      p_sort: "most_upvoted",
      p_limit: 5,
      p_offset: 0,
    }) as Array<Record<string, any>>;
    expect(rows).toHaveLength(4);
    expect(rows[0].votes_count).toBe(5); // AGI timelines topic
    expect(rows[0].comments_count).toBe(1);
    expect(rows[0].creator.first_name).toBe("Maya");
    expect(rows.every((r) => r.type === "statement")).toBe(true);
  });

  it("questions via speaker x_handle without @", () => {
    const rows = call("get_topics_with_stats", {
      p_podcast_id: IDS.podcastJre,
      p_speaker_x_handle: "id_aa_carmack",
      p_type: "question",
      p_limit: 5,
      p_offset: 0,
    }) as Array<Record<string, any>>;
    expect(rows).toHaveLength(3);
    expect(rows[0].votes_count).toBe(4); // open-source Keen question
  });

  describe("ordering: votes -> recency -> non-AI preferred -> id", () => {
    // Hand-built rows (not the shared fixtures) so every tiebreak level can be
    // exercised independently — mirrors the production ORDER BY in
    // get_topics_with_stats/get_podcast_page_bundle
    // (20260905035905_get_podcast_page_bundle.sql):
    //   votes_count DESC, created_at DESC, (source IS DISTINCT FROM 'ai') DESC, id
    function orderingStore(): DemoStore {
      const store = new DemoStore();
      const podcastId = "pod-order-test";
      const topics = [
        // Highest votes (3) — wins regardless of being the oldest row.
        { id: "d", type: "statement", title: "D", podcast_id: podcastId, creator_id: "c1", source: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" },
        // Everything below ties on votes_count (2) — recency, then AI-ness,
        // then id decide the rest.
        { id: "e", type: "statement", title: "E", podcast_id: podcastId, creator_id: "c1", source: null, created_at: "2026-01-05T00:00:00Z", updated_at: "2026-01-05T00:00:00Z" },
        { id: "a", type: "statement", title: "A", podcast_id: podcastId, creator_id: "c1", source: null, created_at: "2026-01-03T00:00:00Z", updated_at: "2026-01-03T00:00:00Z" },
        { id: "c", type: "statement", title: "C", podcast_id: podcastId, creator_id: "c1", source: null, created_at: "2026-01-03T00:00:00Z", updated_at: "2026-01-03T00:00:00Z" },
        // Same votes AND same created_at as A/C, but AI-sourced — ranks after
        // both despite matching everything else that's been checked so far.
        { id: "b", type: "statement", title: "B", podcast_id: podcastId, creator_id: "c1", source: "ai", created_at: "2026-01-03T00:00:00Z", updated_at: "2026-01-03T00:00:00Z" },
      ];
      const topic_votes = [
        { id: "v1", topic_id: "d", voter_id: "u1", created_at: "2026-01-01T00:00:00Z" },
        { id: "v2", topic_id: "d", voter_id: "u2", created_at: "2026-01-01T00:00:00Z" },
        { id: "v3", topic_id: "d", voter_id: "u3", created_at: "2026-01-01T00:00:00Z" },
        { id: "v4", topic_id: "e", voter_id: "u1", created_at: "2026-01-05T00:00:00Z" },
        { id: "v5", topic_id: "e", voter_id: "u2", created_at: "2026-01-05T00:00:00Z" },
        { id: "v6", topic_id: "a", voter_id: "u1", created_at: "2026-01-03T00:00:00Z" },
        { id: "v7", topic_id: "a", voter_id: "u2", created_at: "2026-01-03T00:00:00Z" },
        { id: "v8", topic_id: "c", voter_id: "u1", created_at: "2026-01-03T00:00:00Z" },
        { id: "v9", topic_id: "c", voter_id: "u2", created_at: "2026-01-03T00:00:00Z" },
        { id: "v10", topic_id: "b", voter_id: "u1", created_at: "2026-01-03T00:00:00Z" },
        { id: "v11", topic_id: "b", voter_id: "u2", created_at: "2026-01-03T00:00:00Z" },
      ];
      store.seed({ topics, topic_votes, topic_comments: [], profiles: [] });
      return store;
    }

    it("get_topics_with_stats (p_sort=most_upvoted) applies the full chain", () => {
      const rows = RPC_HANDLERS["get_topics_with_stats"](orderingStore(), {
        p_podcast_id: "pod-order-test",
        p_sort: "most_upvoted",
        p_limit: 50,
        p_offset: 0,
      }) as Array<Record<string, any>>;

      // D (3 votes) first; then, among the votes=2 tie: E (newest), then A
      // and C (same votes+date, non-AI, id tiebreak "a" < "c"), then B (same
      // votes+date as A/C but AI-sourced, so it trails them).
      expect(rows.map((r) => r.id)).toEqual(["d", "e", "a", "c", "b"]);
    });
  });
});

describe("scalar counters", () => {
  it("shares and page views count fixture rows", () => {
    expect(
      call("get_nomination_shares_count", {
        p_podcast_id: IDS.podcastJre,
        p_nominee_profile_id: IDS.profCarmack,
        p_platform: null,
        p_sharer_id: null,
        p_days: null,
      }),
    ).toBe(9);
    expect(
      call("get_nomination_page_views", {
        p_podcast_id: IDS.podcastJre,
        p_nominee_profile_id: IDS.profCarmack,
      }),
    ).toBe(38);
  });

  it("votes count with distinct narrowing", () => {
    expect(call("get_podcast_nomination_votes_count", { p_podcast_id: IDS.podcastJre })).toBe(17);
    expect(
      call("get_podcast_nomination_votes_count", {
        p_podcast_id: IDS.podcastJre,
        p_distinct_x_handle: true,
      }),
    ).toBe(2);
  });
});

describe("recent pledge totals / signer stats", () => {
  it("recent pledge totals preserve the U11 aggregate shape at honest zeroes", () => {
    expect(call("get_recent_pledge_totals", {})).toEqual([
      { total_fans: 0, total_amount_cents: 0, total_pledges: 0 },
    ]);
  });

  it("signer stats resolves a signer by email", () => {
    const rows = call("get_nomination_signer_stats", {
      p_podcast_id: IDS.podcastJre,
      p_x_handle: "id_aa_carmack",
      p_email: "maya.chen@example.com",
    }) as Array<Record<string, any>>;
    expect(rows[0].signature_number).toBe(1);
  });
});

describe("rpcs App Router pages call (once ledgered, now handled)", () => {
  it("get_user_activity_feed: the fan's votes newest first, paged, with the total on every row", () => {
    const first = call("get_user_activity_feed", { user_id: IDS.voterMaya, current_page: 1, items_per_page: 1 }) as Array<Record<string, unknown>>;
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ activity_type: "podcast_nomination_vote", podcast_slug: "lex-fridman-podcast", nominee_first_name: "Sam" });
    expect(Number(first[0].total_count)).toBeGreaterThanOrEqual(2);
    expect(call("get_user_activity_feed", { user_id: "00000000-0000-0000-0000-000000000000", current_page: 1, items_per_page: 10 })).toEqual([]);
  });
});
