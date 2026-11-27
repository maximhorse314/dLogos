import { APPEARED_GRACE_DAYS, nominationBadge, type NominationAppearance } from "@/services/nominations";

const FIRST_VOTE = "2026-09-10T12:00:00.000Z";
const DAY = 86_400_000;
const before = (days: number, extraMs = 0) => new Date(Date.parse(FIRST_VOTE) - days * DAY - extraMs).toISOString();
const seen = (publishedAt: string | null): NominationAppearance => ({ podcastSlug: "the-show", episodeSlug: "ep-1", title: "Episode", publishedAt });
const status = (s: string, url: string | null = null, note: string | null = null) => ({ status: s, url, note });
const row = (s: ReturnType<typeof status>, appearance: NominationAppearance | null, firstVoteAt: string | null = FIRST_VOTE) => ({ status: s, appearance, firstVoteAt });
const EPISODE = { kind: "episode", podcastSlug: "the-show", episodeSlug: "ep-1" } as const;

describe("nominationBadge (first match wins)", () => {
  it("admin appeared wins, and links our episode when one is detected", () => {
    expect(nominationBadge(row(status("appeared", "https://youtu.be/x"), seen("2026-10-03T00:00:00.000Z")))).toEqual({
      kind: "appeared",
      on: "2026-10-03T00:00:00.000Z",
      link: EPISODE,
      note: null,
    });
  });

  it("admin appeared with only a pre-vote detection keeps the admin's URL, not the old episode", () => {
    expect(nominationBadge(row(status("appeared", "https://youtu.be/new"), seen(before(400))))).toEqual({
      kind: "appeared",
      on: null,
      link: { kind: "url", url: "https://youtu.be/new" },
      note: null,
    });
  });

  it("admin appeared with no detection links the admin URL", () => {
    expect(nominationBadge(row(status("appeared", "https://youtu.be/x", "Ep 12"), null))).toEqual({
      kind: "appeared",
      on: null,
      link: { kind: "url", url: "https://youtu.be/x" },
      note: "Ep 12",
    });
  });

  it("admin appeared with neither a URL nor a detection has no link", () => {
    expect(nominationBadge(row(status("appeared"), null))).toEqual({ kind: "appeared", on: null, link: null, note: null });
  });

  it(`detected on or after the first vote minus ${APPEARED_GRACE_DAYS} days → appeared`, () => {
    expect(nominationBadge(row(status("accepted"), seen(before(7))))?.kind).toBe("appeared");
    expect(nominationBadge(row(status("contacted"), seen("2026-10-03T00:00:00.000Z")))).toEqual({
      kind: "appeared",
      on: "2026-10-03T00:00:00.000Z",
      link: EPISODE,
      note: null,
    });
  });

  it("detected more than 7 days before the first vote → on_before", () => {
    expect(nominationBadge(row(status("accepted"), seen(before(7, 1000))))).toEqual({ kind: "on_before", on: before(7, 1000), link: EPISODE, note: null });
  });

  it("admin scheduled beats a detection before the first vote", () => {
    expect(nominationBadge(row(status("scheduled", null, "Next week"), seen(before(30))))).toEqual({ kind: "scheduled", on: null, link: null, note: "Next week" });
  });

  it("admin contacted beats a detection before the first vote", () => {
    expect(nominationBadge(row(status("contacted"), seen(before(30))))?.kind).toBe("contacted");
  });

  it("no first vote → appeared", () => {
    expect(nominationBadge(row(status("accepted"), seen(before(400)), null))?.kind).toBe("appeared");
  });

  it("undated appearance → appeared, no date", () => {
    expect(nominationBadge(row(status("accepted"), seen(null)))).toEqual({ kind: "appeared", on: null, link: EPISODE, note: null });
  });

  it("accepted with nothing detected → null", () => {
    expect(nominationBadge(row(status("accepted"), null))).toBeNull();
  });
});
