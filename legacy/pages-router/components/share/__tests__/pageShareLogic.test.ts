/**
 * The share section's pure half: which families a page kind offers, which get
 * WITHHELD with a reason, and the empty case that makes the section render
 * nothing at all.
 *
 * The withhold path is the one worth pinning: a conditional family drawn on a
 * count nobody measured would state a zero the page never read.
 */

import { podcastFamilies as hubPodcastFamilies, speakerFamilies as hubSpeakerFamilies } from "@/components/admin/hub/candidateFamilies";
import { podcastFamilies, speakerFamilies } from "@/lib/share-templates/shared/families";
import { SMALL_COUNT_FLOOR } from "@/lib/share-templates/shared/copy";
import { LEADERBOARD_MIN_ROWS } from "@/lib/share-templates/shared/availability";
import type { PodcastCardData, SpeakerCardData } from "@/lib/share-templates/shared/types";
import {
  SHARE_SECTION_SURFACE,
  SHARE_SECTION_TITLE,
  shareCardFilename,
  shareSectionCards,
  shareSectionTarget,
  shareSectionText,
  shareSectionUrl,
  type PodcastShareFacts,
  type PodcastShareSubject,
  type SpeakerShareFacts,
  type SpeakerShareSubject,
} from "@/components/share/pageShareLogic";

const PODCAST: PodcastShareSubject = {
  kind: "podcast",
  podcastId: "pod-1",
  slug: "the-joe-rogan-experience",
  name: "The Joe Rogan Experience",
  imageUrl: "https://example.com/art.jpg",
  hostXHandle: "@joerogan",
};

const SPEAKER: SpeakerShareSubject = {
  kind: "speaker",
  profileId: "prof-1",
  slug: "michael-saylor-abc123",
  xHandle: "@saylor",
  name: "Michael Saylor",
  imageUrl: "https://example.com/face.jpg",
};

const guest = (name: string, votes: number): PodcastCardData["topGuests"][number] => ({ guest: { name, imageUrl: null }, votes });
const show = (name: string, votes: number): SpeakerCardData["topShows"][number] => ({ show: { name, imageUrl: null }, votes });

const kinds = (cards: { kind: string }[]) => cards.map((c) => c.kind);

describe("the register is shared with the admin hub", () => {
  // Not a style point: two copies of "which families does a page offer" is
  // exactly how the fan's carousel and the admin's gallery would drift.
  it("the hub composes its podcast/speaker families with these same functions", () => {
    expect(hubPodcastFamilies).toBe(podcastFamilies);
    expect(hubSpeakerFamilies).toBe(speakerFamilies);
  });
});

/**
 * RESTATED for the v3 print set. The public section draws the SAME register the
 * admin gallery does, so the five new podcast families and the six new speaker
 * ones reach a fan's carousel too — which is the point of the register having
 * one source. The assertions below therefore name what each set of FACTS
 * earns, rather than a fixed pair.
 */
describe("which families a kind offers", () => {
  it("a podcast offers its default and its leaderboard once the board earns it", () => {
    const facts: PodcastShareFacts = {
      nominationsCount: 42,
      votesTotal: 900,
      topGuests: [guest("A", 30), guest("B", 20), guest("C", 10)],
    };
    const { offered, withheld } = shareSectionCards(PODCAST, facts);
    // Three guests earns the leaderboard, the duel and the podium; the WALL
    // wants four faces and the CROWD wants a public voter, which this read has
    // none of.
    expect(kinds(offered)).toEqual(["podcast-default", "podcast-leaderboard", "podcast-board", "podcast-duel", "podcast-podium"]);
    expect(kinds(withheld.map((w) => ({ kind: w.kind })) as never)).toEqual(["podcast-wall", "podcast-crowd"]);
  });

  it("a speaker offers their default and their momentum once the window is measured", () => {
    const facts: SpeakerShareFacts = {
      card: { showsCount: 7, votesTotal: 1200, topShows: [show("JRE", 800)] },
      momentum: { windowDays: 90, votesInWindow: 140, topShowsInWindow: [show("JRE", 140)] },
    };
    const { offered, withheld } = shareSectionCards(SPEAKER, facts);
    // One show earns the tally (both alignments) and the plinth; ROOMS and the
    // DUEL need two known shows, and the CROWD needs a public voter.
    expect(kinds(offered)).toEqual(["speaker-default", "speaker-momentum", "speaker-tally", "speaker-tally-centred", "speaker-plinth"]);
    expect(withheld.map((w) => w.kind)).toEqual(["speaker-rooms", "speaker-duel", "speaker-crowd"]);
  });
});

describe("the withhold path", () => {
  it("withholds the leaderboard, with its reason, when the board was not read", () => {
    // What every first render looks like: the section draws before its board
    // read answers, so the count is unknown rather than zero.
    const { offered, withheld } = shareSectionCards(PODCAST, null);
    expect(kinds(offered)).toEqual(["podcast-default"]);
    // Every conditional family says what it is missing, and none of them
    // reports a zero: an unread board is unknown, not empty.
    expect(withheld).toEqual([
      { kind: "podcast-leaderboard", reason: "Nomination count unknown" },
      { kind: "podcast-board", reason: "Nomination count unknown" },
      { kind: "podcast-wall", reason: "Nomination count unknown" },
      { kind: "podcast-duel", reason: "Needs 2 guests with counts: 0 guests known" },
      { kind: "podcast-crowd", reason: "No public voter known" },
      { kind: "podcast-podium", reason: "Needs 3 guests with counts: 0 guests known" },
    ]);
  });

  it("withholds the leaderboard when the board is too short to rank", () => {
    const facts: PodcastShareFacts = { nominationsCount: 2, votesTotal: 5, topGuests: [guest("A", 3), guest("B", 2)] };
    const { offered, withheld } = shareSectionCards(PODCAST, facts);
    // Two guests is a duel, not a board: the leaderboard, the wall and the
    // podium all stand down while the duel earns its two.
    expect(kinds(offered)).toEqual(["podcast-default", "podcast-board", "podcast-duel"]);
    expect(withheld.find((w) => w.kind === "podcast-leaderboard")!.reason).toContain(`Needs ${LEADERBOARD_MIN_ROWS} guests to rank`);
  });

  it("withholds momentum when the window was not measured, and says so", () => {
    const facts: SpeakerShareFacts = {
      card: { showsCount: 3, votesTotal: 40, topShows: [show("JRE", 40)] },
      momentum: { windowDays: 90, votesInWindow: null, topShowsInWindow: [] },
    };
    const { offered, withheld } = shareSectionCards(SPEAKER, facts);
    expect(kinds(offered)).toEqual(["speaker-default", "speaker-tally", "speaker-tally-centred", "speaker-plinth"]);
    // "Not measured" and not "0 votes": null is a read we did not get.
    expect(withheld.find((w) => w.kind === "speaker-momentum")!.reason).toBe("Not measured over the last 90 days");
  });

  it("withholds momentum below the small-count floor rather than drawing a small numeral", () => {
    const facts: SpeakerShareFacts = {
      card: { showsCount: 3, votesTotal: 40, topShows: [] },
      momentum: { windowDays: 90, votesInWindow: SMALL_COUNT_FLOOR - 1, topShowsInWindow: [] },
    };
    const { offered, withheld } = shareSectionCards(SPEAKER, facts);
    // votesTotal 40 clears the floor, so the tally still stands; it is the
    // WINDOWED figure that is too small, and only the windowed families care.
    expect(kinds(offered)).toEqual(["speaker-default", "speaker-tally", "speaker-tally-centred"]);
    expect(withheld.find((w) => w.kind === "speaker-momentum")!.reason).toContain(`Below the floor of ${SMALL_COUNT_FLOOR} votes`);
  });

  it("still offers the default card when the read failed entirely", () => {
    // The default family is the fallback the others degrade to; a failed read
    // must leave a page with a share card, not with an empty section.
    const { offered } = shareSectionCards(SPEAKER, null);
    expect(kinds(offered)).toEqual(["speaker-default"]);
  });
});

describe("the empty case", () => {
  it("offers nothing for a subject the page could not identify", () => {
    expect(shareSectionCards(null, null)).toEqual({ offered: [], withheld: [] });
  });
});

describe("what gets shared", () => {
  it("binds a podcast to the podcast target and its own page URL", () => {
    expect(shareSectionTarget(PODCAST)).toEqual({
      kind: "podcast",
      podcastId: "pod-1",
      podcastName: "The Joe Rogan Experience",
      podcastSlug: "the-joe-rogan-experience",
    });
    expect(shareSectionUrl(PODCAST, "https://dlogos.xyz")).toBe("https://dlogos.xyz/podcasts/the-joe-rogan-experience");
    expect(SHARE_SECTION_SURFACE.podcast).toBe("podcast_share_section");
  });

  it("binds a speaker to the speaker profile target and their profile URL", () => {
    expect(shareSectionTarget(SPEAKER)).toEqual({
      kind: "profile",
      profileType: "speaker",
      profileId: "prof-1",
      profileSlug: "michael-saylor-abc123",
      xHandle: "@saylor",
    });
    expect(shareSectionUrl(SPEAKER, "https://dlogos.xyz")).toBe("https://dlogos.xyz/profiles/michael-saylor-abc123");
    expect(SHARE_SECTION_SURFACE.speaker).toBe("speaker_share_section");
  });

  it("falls back to the handle for a speaker with no slug", () => {
    expect(shareSectionUrl({ ...SPEAKER, slug: null }, "https://dlogos.xyz")).toBe("https://dlogos.xyz/profiles/saylor");
  });

  it("writes the message in the register: no exclamation, no em dash, no hype", () => {
    const messages = [shareSectionText(PODCAST), shareSectionText(SPEAKER)];
    for (const m of messages) {
      expect(m).not.toMatch(/[!—]/);
      expect(m).not.toMatch(/\b(amazing|incredible|seamless|powerful|simply|just|easily)\b/i);
      expect(m).toContain("@dLogosxyz");
      // The URL is the chokepoint's to append, once, per platform.
      expect(m).not.toMatch(/https?:\/\//);
    }
    expect(messages[0]).toContain("The Joe Rogan Experience (@joerogan)");
    expect(messages[1]).toContain("@saylor");
  });

  it("titles the section the way the guest page titles its own", () => {
    expect(SHARE_SECTION_TITLE).toEqual({ podcast: "Share this podcast", speaker: "Share this speaker" });
  });
});

describe("the page's persisted share overrides", () => {
  it("reaches the card, so the on-page preview is the card the admin configured", () => {
    const { offered } = shareSectionCards(PODCAST, null, { podcastImageUrl: "https://example.com/override.png" });
    const card = offered[0];
    if (card.item.kind !== "podcast-default") throw new Error("expected the podcast default family");
    expect(card.item.data.podcast.imageUrl).toContain("override.png");
  });
});

describe("shareCardFilename", () => {
  it("names the file after the page slug and the card family", () => {
    expect(shareCardFilename(PODCAST, "podcast-leaderboard")).toBe(`dlogos-${PODCAST.slug}-podcast-leaderboard.png`);
  });

  it("falls back from a speaker's slug to the handle, then the name", () => {
    const base = { kind: "speaker" as const, name: "Ada Lovelace" };
    expect(shareCardFilename({ ...base, slug: "ada-9f", xHandle: "@ada" }, "speaker-default")).toBe(
      "dlogos-ada-9f-speaker-default.png",
    );
    expect(shareCardFilename({ ...base, slug: null, xHandle: "@Ada_L" }, "speaker-default")).toBe(
      "dlogos-ada-l-speaker-default.png",
    );
    expect(shareCardFilename({ ...base, slug: null, xHandle: null }, "speaker-default")).toBe(
      "dlogos-ada-lovelace-speaker-default.png",
    );
  });
});
