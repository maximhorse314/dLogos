import {
  buildChampionActions,
  countableChampionActions,
  describeActivityCounts,
  doneChampionActions,
  lastSeenKey,
  LAST_SEEN_MIN_AGE_MS,
  nextChampionAction,
  readLastSeen,
  relativeAgo,
  summarizeActivitySince,
  writeLastSeen,
  type ChampionActionInput,
} from "../championHubLogic";
import type { V3Activity } from "@/components/podcast/v3/types";

const base: ChampionActionInput = {
  hasVoted: false,
  hasComment: false,
  hasBoosted: false,
  boostAvailable: true,
  pledgeAvailable: false,
  cardsAvailable: true,
  questionsAvailable: true,
  highlightsAvailable: true,
};

function act(partial: Partial<V3Activity> & { createdAt: string }): V3Activity {
  return {
    id: Math.random().toString(36),
    type: "vote",
    actor: { name: "Maya", handle: "", avatar: "" },
    ...partial,
  } as V3Activity;
}

describe("buildChampionActions", () => {
  it("drops the acts this page does not offer", () => {
    const ids = buildChampionActions({ ...base, boostAvailable: false, cardsAvailable: false }).map((a) => a.id);
    expect(ids).not.toContain("boost");
    expect(ids).not.toContain("card");
    expect(ids[0]).toBe("vote");
  });

  it("lists pledging as coming soon and leaves it out of the count while the page takes no pledges", () => {
    const actions = buildChampionActions(base);
    expect(actions.find((a) => a.id === "pledge")).toEqual({ id: "pledge", done: false, comingSoon: true });
    expect(countableChampionActions(actions).map((a) => a.id)).not.toContain("pledge");
  });

  it("offers pledging as a real act, and counts it, once the page takes pledges", () => {
    const actions = buildChampionActions({ ...base, pledgeAvailable: true });
    expect(actions.find((a) => a.id === "pledge")).toEqual({ id: "pledge", done: false });
    expect(countableChampionActions(actions).map((a) => a.id)).toContain("pledge");
  });

  it("never marks a share as done, because no per-fan share read exists", () => {
    const actions = buildChampionActions({ ...base, hasVoted: true, hasComment: true, hasBoosted: true });
    expect(actions.find((a) => a.id === "share")?.done).toBe(false);
  });

  it("marks only what the page can prove", () => {
    const done = doneChampionActions(
      buildChampionActions({ ...base, hasVoted: true, hasBoosted: true }),
    );
    expect(done).toEqual(["vote", "boost"]);
  });
});

describe("nextChampionAction", () => {
  it("is the vote until the fan has voted", () => {
    expect(nextChampionAction(buildChampionActions({ ...base, hasComment: true }))).toBe("vote");
  });

  it("asks for a reason after the vote, then share", () => {
    expect(nextChampionAction(buildChampionActions({ ...base, hasVoted: true }))).toBe("voice");
    expect(
      nextChampionAction(buildChampionActions({ ...base, hasVoted: true, hasComment: true })),
    ).toBe("share");
  });
});

describe("summarizeActivitySince", () => {
  const now = Date.parse("2026-09-26T12:00:00Z");
  const since = now - 24 * 60 * 60 * 1000;

  it("counts only rows newer than the cutoff, by kind", () => {
    const s = summarizeActivitySince(
      [
        act({ createdAt: "2026-09-26T10:00:00Z" }),
        act({ createdAt: "2026-09-26T09:00:00Z", type: "question" }),
        act({ createdAt: "2026-09-26T08:00:00Z", type: "pledge", boosted: true }),
        act({ createdAt: "2026-09-20T08:00:00Z" }),
      ],
      since,
    );
    expect(s).toMatchObject({ votes: 1, questions: 1, boosts: 1, pledges: 0, total: 3, capped: false });
    expect(s.latest?.createdAt).toBe("2026-09-26T10:00:00Z");
  });

  it("flags the count as a floor when every row in the page is new", () => {
    const s = summarizeActivitySince(
      [act({ createdAt: "2026-09-26T10:00:00Z" }), act({ createdAt: "2026-09-26T11:00:00Z" })],
      since,
    );
    expect(s.capped).toBe(true);
    expect(describeActivityCounts(s)).toBe("2 votes, and more");
  });

  it("falls back to the newest row overall when nothing is new", () => {
    const s = summarizeActivitySince([act({ createdAt: "2026-09-20T08:00:00Z" })], since);
    expect(s.total).toBe(0);
    expect(s.latest?.createdAt).toBe("2026-09-20T08:00:00Z");
    expect(describeActivityCounts(s)).toBe("");
  });

  it("ignores rows with an unreadable date", () => {
    const s = summarizeActivitySince([act({ createdAt: "not a date" })], since);
    expect(s.total).toBe(0);
    expect(s.latest).toBeNull();
  });
});

describe("describeActivityCounts", () => {
  it("joins with commas and a final and", () => {
    expect(
      describeActivityCounts({
        votes: 5,
        comments: 0,
        questions: 2,
        topics: 0,
        boosts: 1,
        pledges: 0,
        total: 8,
        capped: false,
        latest: null,
      }),
    ).toBe("5 votes, 2 questions and 1 boost");
  });
});

describe("last seen", () => {
  beforeEach(() => window.localStorage.clear());
  const key = lastSeenKey("pod-1", "@Saylor");

  it("has no previous look on a first visit", () => {
    expect(readLastSeen(key, 1_000_000)).toBeNull();
  });

  it("keeps the earlier baseline across quick reloads", () => {
    const t0 = 1_000_000_000;
    writeLastSeen(key, t0);
    const t1 = t0 + 2 * LAST_SEEN_MIN_AGE_MS;
    expect(readLastSeen(key, t1)).toBe(t0);
    writeLastSeen(key, t1);
    // A reload a minute later still compares against t0, not against t1.
    expect(readLastSeen(key, t1 + 60_000)).toBe(t0);
  });

  it("is case-insensitive on the nominee key", () => {
    expect(lastSeenKey("pod-1", "@Saylor")).toBe(lastSeenKey("pod-1", "@saylor"));
  });
});

describe("relativeAgo", () => {
  it("rounds to a glanceable unit", () => {
    const now = 10_000_000_000;
    expect(relativeAgo(now - 30_000, now)).toBe("just now");
    expect(relativeAgo(now - 5 * 60_000, now)).toBe("5m ago");
    expect(relativeAgo(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(relativeAgo(now - 2 * 86_400_000, now)).toBe("2d ago");
  });
});
