import {
  entityDisplayName,
  optionShares,
  resolvePoll,
  resolvePollSubject,
  type RawPollRow,
} from "@/services/polls/resolve";
import { isValidPollSlug, pollSlug, slugifyQuestion } from "@/services/polls/slug";
import { parsePollsSettings, isRunDue, DEFAULT_POLLS_SETTINGS } from "@/services/appConfig/pollsSettings";

const baseRow: RawPollRow = {
  id: "p1",
  slug: "which-mic-abc123",
  kind: "guest",
  archetype: "which_mic",
  question: "Which mic should Saylor take first?",
  stake: "Top pick gets the room opened.",
  categories: ["technology"],
  status: "open",
  source: "ai",
  subject_type: "speaker",
  votes_count: 10,
  opened_at: "2026-08-01T00:00:00Z",
  decided_at: null,
  outcome: null,
  created_at: "2026-08-01T00:00:00Z",
};

describe("entityDisplayName", () => {
  it("prefers a podcast name, composes a profile name, falls back to username", () => {
    expect(entityDisplayName({ name: "The Joe Rogan Experience" })).toBe("The Joe Rogan Experience");
    expect(entityDisplayName({ first_name: "Michael", last_name: "Saylor" })).toBe("Michael Saylor");
    expect(entityDisplayName({ first_name: "Cher" })).toBe("Cher");
    expect(entityDisplayName({ username: "saylor" })).toBe("saylor");
    expect(entityDisplayName(null)).toBe("");
  });
});

describe("subject resolution", () => {
  it("reads a nomination as the person, in the room, and links the pairing", () => {
    const subject = resolvePollSubject({
      ...baseRow,
      subject_type: "nomination",
      nomination: {
        id: "n1",
        podcast_id: "pod1",
        nominee: { id: "prof1", first_name: "Michael", last_name: "Saylor", slug: "michael-saylor", image_url: "http://x/a.jpg" },
        podcast: { id: "pod1", name: "JRE", slug: "jre-123", image_url: "http://x/b.jpg" },
      },
    });
    expect(subject).toMatchObject({
      type: "nomination",
      id: "n1",
      name: "Michael Saylor",
      shape: "person",
      href: "/podcasts/jre-123/guests/michael-saylor",
      podcastName: "JRE",
    });
    // An http image is not rendered (next/image takes https only): the placeholder stands in.
    expect(subject?.image).toBe("/images/podcast_banner.png");
  });

  it("gives a speaker a person shape and a podcast a show shape", () => {
    expect(
      resolvePollSubject({ ...baseRow, speaker: { id: "s1", first_name: "Lily", slug: "lily", image_url: null } }),
    ).toMatchObject({ type: "speaker", shape: "person", href: "/profiles/lily", image: null });

    expect(
      resolvePollSubject({
        ...baseRow,
        subject_type: "podcast",
        podcast: { id: "pod1", name: "JRE", slug: "jre-123", image_url: null },
      }),
    ).toMatchObject({ type: "podcast", shape: "show", href: "/podcasts/jre-123" });
  });

  it("returns null rather than a half-built subject", () => {
    expect(resolvePollSubject(baseRow)).toBeNull();
  });
});

describe("resolvePoll", () => {
  it("keeps the model's evidence out of the public shape", () => {
    const row = { ...baseRow, evidence: [{ title: "t", url: "u" }], needs_link: true };
    expect(resolvePoll(row).evidence).toBeUndefined();
    expect(resolvePoll(row, { includeAdminFields: true }).evidence).toHaveLength(1);
    expect(resolvePoll(row, { includeAdminFields: true }).needsLink).toBe(true);
  });

  it("orders options by position", () => {
    const poll = resolvePoll({
      ...baseRow,
      options: [
        { id: "b", position: 1, label: "B", votes_count: 1, is_winner: false },
        { id: "a", position: 0, label: "A", votes_count: 2, is_winner: false },
      ],
    });
    expect(poll.options.map((o) => o.label)).toEqual(["A", "B"]);
  });
});

describe("optionShares", () => {
  it("is all zeroes before anyone votes", () => {
    const shares = optionShares([
      { id: "a", position: 0, label: "A", votesCount: 0, isWinner: false, entity: null },
      { id: "b", position: 1, label: "B", votesCount: 0, isWinner: false, entity: null },
    ]);
    expect(shares).toEqual({ a: 0, b: 0 });
  });

  it("always sums to exactly 100, including on thirds", () => {
    const shares = optionShares([
      { id: "a", position: 0, label: "A", votesCount: 1, isWinner: false, entity: null },
      { id: "b", position: 1, label: "B", votesCount: 1, isWinner: false, entity: null },
      { id: "c", position: 2, label: "C", votesCount: 1, isWinner: false, entity: null },
    ]);
    expect(Object.values(shares).reduce((s, n) => s + n, 0)).toBe(100);
  });
});

describe("permalink slugs", () => {
  it("builds a readable stem plus a short tail", () => {
    expect(pollSlug("Which mic should Saylor take first?", "abc123def")).toBe(
      "which-mic-should-saylor-take-first-abc123",
    );
  });

  it("cuts on a word boundary rather than mid-word", () => {
    const long = "Should the next Vaclav Smil episode about energy and food be split into two parts";
    expect(slugifyQuestion(long).endsWith("-")).toBe(false);
    expect(slugifyQuestion(long).length).toBeLessThanOrEqual(64);
  });

  it("still produces a usable slug for a question with no latin characters", () => {
    expect(pollSlug("？？？", "abc123")).toBe("poll-abc123");
  });

  it("validates shape", () => {
    expect(isValidPollSlug("which-mic-abc123")).toBe(true);
    expect(isValidPollSlug("Which-Mic")).toBe(false);
    expect(isValidPollSlug("trailing-")).toBe(false);
  });
});

describe("polls settings", () => {
  it("falls back to DISABLED on anything unreadable", () => {
    // Fails closed, unlike the seeding guardrails: this writes public content
    // unattended, so silence must mean "do nothing".
    expect(parsePollsSettings(null).enabled).toBe(false);
    expect(parsePollsSettings("not json").enabled).toBe(false);
    expect(parsePollsSettings({ enabled: "yes" }).enabled).toBe(false);
  });

  it("parses a stored JSON string", () => {
    const parsed = parsePollsSettings(JSON.stringify({ ...DEFAULT_POLLS_SETTINGS, enabled: true, maxOpen: 5 }));
    expect(parsed.enabled).toBe(true);
    expect(parsed.maxOpen).toBe(5);
  });

  it("never lets the option max sit below the min", () => {
    const parsed = parsePollsSettings({ ...DEFAULT_POLLS_SETTINGS, optionCountMin: 4, optionCountMax: 2 });
    expect(parsed.optionCountMax).toBeGreaterThanOrEqual(parsed.optionCountMin);
  });

  it("only runs when due, and never while disabled", () => {
    const on = { ...DEFAULT_POLLS_SETTINGS, enabled: true, runsPerDay: 1, hourUtc: 13 };
    expect(isRunDue(on, 13)).toBe(true);
    expect(isRunDue(on, 14)).toBe(false);
    expect(isRunDue({ ...on, enabled: false }, 13)).toBe(false);
    const four = { ...on, runsPerDay: 4, hourUtc: 1 };
    expect([1, 7, 13, 19].every((h) => isRunDue(four, h))).toBe(true);
    expect(isRunDue(four, 2)).toBe(false);
  });
});
