/**
 * Sales-motion tailoring (?slug= / ?hostName=): the pure builders that turn a
 * prod payload into StudioData. The arithmetic rules the demo data holds by
 * construction (voteSources sum to votes, momentum buckets sum to the stat
 * beside them, widget rows agree with the board's widget sources) must hold
 * for DERIVED data too — g65: no figure a reviewer can cross-check by eye may
 * disagree with the figure next to it.
 */
import { studioData } from "../data";
import { WIDGET_SOURCE_LABEL } from "../studioLogic";
import {
  buildRealGuests,
  buildSocialLinks,
  buildTagline,
  buildTailoredStudioData,
  buildVoteStats,
  deriveShortName,
  formatEpisodeDuration,
  formatFollowers,
  looksLikePersonName,
  mapProfileHits,
  parseGuestFromTitle,
  parseStudioOverride,
  resolveHostName,
  rewriteWidgetHost,
  splitVoteSources,
  trimDescription,
  websiteHost,
} from "../prodStudio";
import type { ProdNomination, ProdPodcast, ProdStudioPayload } from "../prodStudio";

const NOW = new Date("2026-08-05T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const iso = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY).toISOString();

const PROD_PODCAST: ProdPodcast = {
  id: "p1",
  name: "High Five Energy Founders",
  slug: "high-five-energy-founders-875868dd",
  description:
    "Jeffrey Chernick sits down with legendary founders behind $200B+ in exits to unpack the raw pivots, failures, and mindset shifts that built icons.",
  categories: ["Entrepreneurship", "Startups"],
  image_url: "https://storage.buzzsprout.com/abc.jpg",
  total_episodes_count: 7,
  website_url: "https://www.jeffreychernick.com/podcast",
  host: "Jeffrey Chernick",
  host_x_handle: "@jeffreychernick",
  social_links: [
    { name: "Website", url: "https://www.jeffreychernick.com/podcast" },
    { name: "Apple Podcasts", url: "https://podcasts.apple.com/us/podcast/id1872142713" },
    { name: "RSS", url: "https://rss.buzzsprout.com/2590237.rss" },
  ],
  hero_title: null,
  hero_description: null,
  nominations_count: 0,
  votes_count: 0,
};

function nomination(over: Partial<ProdNomination> & { votes_count: number }): ProdNomination {
  return {
    first_signed_at: iso(56),
    latest_signed_at: iso(0),
    nominee: {
      slug: "richard-heart-7b4556",
      x_handle: "@richardheartwin",
      first_name: "Richard",
      last_name: "Heart",
      image_url: "https://pbs.twimg.com/pic.jpg",
      bio: "Bio line.",
      ...(over.nominee ?? {}),
    },
    signatures: [],
    ...over,
  };
}

const PAYLOAD_NO_NOMS: ProdStudioPayload = {
  podcast: PROD_PODCAST,
  nominations: [],
  episodes: [
    {
      id: "e1",
      title: "From Bankruptcy to a $5.2 Billion Space IPO | Eric Salwan of Firefly",
      date_published: "2026-06-30T16:00:00+00:00",
      duration: 3776,
      audio_url: "https://www.buzzsprout.com/1.mp3",
      image_url: "https://storage.buzzsprout.com/abc.jpg",
    },
  ],
  warnings: [],
};

describe("parseStudioOverride", () => {
  it("accepts a prod slug and a host name, normalized", () => {
    expect(
      parseStudioOverride({ slug: "High-Five-Energy-Founders-875868dd", hostName: "  Jeffrey   Chernick " })
    ).toEqual({ slug: "high-five-energy-founders-875868dd", hostName: "Jeffrey Chernick" });
  });

  it("rejects junk slugs rather than fetching with them", () => {
    expect(parseStudioOverride({ slug: "../etc/passwd" }).slug).toBeNull();
    expect(parseStudioOverride({ slug: "a b" }).slug).toBeNull();
    expect(parseStudioOverride({}).slug).toBeNull();
  });
});

describe("host name resolution", () => {
  it("trusts a person-shaped prod host and rejects domains and orgs", () => {
    expect(looksLikePersonName("Jeffrey Chernick")).toBe(true);
    expect(looksLikePersonName("wearelatech.com")).toBe(false);
    expect(looksLikePersonName("The Ringer Podcast Network")).toBe(false);
    expect(looksLikePersonName("Team @ Studio71")).toBe(false);
  });

  it("URL param beats prod; an untrustworthy prod host resolves to empty, never wrong", () => {
    expect(resolveHostName("Ada Lovelace", "Jeffrey Chernick")).toBe("Ada Lovelace");
    expect(resolveHostName(null, "Jeffrey Chernick")).toBe("Jeffrey Chernick");
    expect(resolveHostName(null, "buzzsprout.com")).toBe("");
  });
});

describe("identity derivations", () => {
  it("shortName is null when the full name fits, a cut when it does not", () => {
    expect(deriveShortName("High Five Energy Founders")).toBeNull();
    expect(deriveShortName("WeAreLATech Los Angeles Startups Podcast, hosted by Espree Devora")).toBe(
      "WeAreLATech Los Angeles"
    );
  });

  it("tagline shows only nonzero facts, never a zero, and pluralizes by count", () => {
    expect(buildTagline(PROD_PODCAST)).toBe("7 episodes");
    expect(buildTagline({ ...PROD_PODCAST, nominations_count: 3, votes_count: 12 })).toBe(
      "7 episodes · 3 guest requests · 12 votes"
    );
    expect(buildTagline({ ...PROD_PODCAST, total_episodes_count: 1, nominations_count: 1, votes_count: 1 })).toBe(
      "1 episode · 1 guest request · 1 vote"
    );
    expect(buildTagline({ ...PROD_PODCAST, total_episodes_count: 0 })).toBe("Entrepreneurship · Startups · now on dLogos");
  });

  it("a fetched board overrides prod's lagging counters in the tagline", () => {
    // Measured live: a show with 3 real nominations whose podcast record still
    // reports nominations_count 0 — the tagline must agree with the board.
    expect(buildTagline(PROD_PODCAST, { requests: 3, votes: 4 })).toBe("7 episodes · 3 guest requests · 4 votes");
  });

  it("trims a feed description at a sentence, under the cap", () => {
    const t = trimDescription(PROD_PODCAST.description);
    expect(t.length).toBeLessThanOrEqual(220);
    expect(t.endsWith(".")).toBe(true);
  });

  it("maps prod social links, folds twitter urls to X, drops RSS", () => {
    const links = buildSocialLinks(PROD_PODCAST);
    expect(links.map((l) => l.platform)).toEqual(["Website", "Apple Podcasts", "X"]);
    expect(links.find((l) => l.platform === "X")?.url).toBe("https://x.com/jeffreychernick");
  });

  it("websiteHost keeps the path and drops www; rewriteWidgetHost re-homes demo hosts", () => {
    expect(websiteHost(PROD_PODCAST)).toBe("jeffreychernick.com/podcast");
    expect(rewriteWidgetHost("wearelatech.com/guests", "jeffreychernick.com")).toBe("jeffreychernick.com/guests");
    expect(rewriteWidgetHost("blog.wearelatech.com", "jeffreychernick.com")).toBe("blog.jeffreychernick.com");
  });
});

describe("episode mapping", () => {
  it("parses a guest only when the title names one unambiguously", () => {
    expect(parseGuestFromTitle("From Bankruptcy to a $5.2B IPO | Eric Salwan of Firefly")).toBe("Eric Salwan");
    expect(parseGuestFromTitle("The Drummer Led Him to a $1B Company | Scott Dudelson, Swag Bucks")).toBe(
      "Scott Dudelson"
    );
    expect(parseGuestFromTitle("Elevating Self Worth with Lihi Benisty")).toBe("Lihi Benisty");
    expect(parseGuestFromTitle("Part Two: Behind the Pause | Power of Choice: The Personal Side")).toBeNull();
    expect(parseGuestFromTitle("A solo reflection on ten years")).toBeNull();
  });

  it("formats durations in the demo's grammar", () => {
    expect(formatEpisodeDuration(3776)).toBe("1h 03m");
    expect(formatEpisodeDuration(2412)).toBe("40m");
    expect(formatEpisodeDuration(3599)).toBe("1h 00m");
    expect(formatEpisodeDuration(null)).toBe("0m");
  });
});

describe("vote arithmetic (the g65 rules, on derived data)", () => {
  it("voteSources rows sum EXACTLY to votes, with and without a widget", () => {
    for (const votes of [1, 3, 7, 12, 96, 1185]) {
      for (const withWidget of [true, false]) {
        const rows = splitVoteSources(votes, withWidget);
        expect(rows.reduce((a, r) => a + r.votes, 0)).toBe(votes);
        expect(rows.every((r) => r.votes > 0)).toBe(true);
        if (!withWidget) expect(rows.some((r) => r.label === WIDGET_SOURCE_LABEL)).toBe(false);
      }
    }
    expect(splitVoteSources(0, true)).toEqual([]);
  });

  it("a nomination active across the whole window puts all its votes in the trend", () => {
    const guests = buildRealGuests([nomination({ votes_count: 800 })], "show-slug", true, NOW);
    const g = guests[0];
    expect(g.votesTrend).toHaveLength(8);
    expect(g.votesTrend.reduce((a, b) => a + b, 0)).toBe(800);
    expect(g.votesThisWeek).toBe(g.votesTrend[7]);
    expect(g.isReal).toBe(true);
    expect(g.dossier).toBeNull();
    expect(g.nominationUrl).toBe("https://dlogos.xyz/podcasts/show-slug/guests/richard-heart-7b4556");
  });

  it("a dormant nomination honestly shows zero this week", () => {
    const guests = buildRealGuests(
      [nomination({ votes_count: 300, first_signed_at: iso(120), latest_signed_at: iso(30) })],
      "show-slug",
      true,
      NOW
    );
    expect(guests[0].votesThisWeek).toBe(0);
  });

  it("ranks by votes, caps at 10, and keeps public voter names only", () => {
    const noms = Array.from({ length: 12 }, (_, i) =>
      nomination({
        votes_count: 10 + i,
        nominee: { slug: `s-${i}`, x_handle: null, first_name: `N${i}`, last_name: "X", image_url: null, bio: null },
        signatures: [
          { display_name: "Jane D.", first_name: "Jane", is_public: true, created_at: iso(1) },
          { display_name: "Anonymous", first_name: null, is_public: true, created_at: iso(2) },
          { display_name: "Hidden Voter", first_name: null, is_public: false, created_at: iso(3) },
        ],
      })
    );
    const guests = buildRealGuests(noms, "show-slug", true, NOW);
    expect(guests).toHaveLength(10);
    expect(guests[0].votes).toBe(21);
    expect(guests.map((g) => g.votes)).toEqual([...guests.map((g) => g.votes)].sort((a, b) => b - a));
    expect(guests[0].topVoters).toEqual(["Jane D."]);
  });

  it("momentum buckets sum to the stat beside them, for every period", () => {
    const noms = [nomination({ votes_count: 1185 }), nomination({ votes_count: 96, first_signed_at: iso(20) })];
    const { stats, voteTrend } = buildVoteStats(noms, studioData.stats, NOW);
    (["7d", "30d", "90d"] as const).forEach((p) => {
      expect(voteTrend[p].buckets.reduce((a, b) => a + b, 0)).toBe(stats[p].votes);
      expect(voteTrend[p].bucketLabels).toHaveLength(voteTrend[p].buckets.length);
      // Non-vote stats stay the demo's — they were not derived, so they must
      // not pretend to have been.
      expect(stats[p].pageViews).toBe(studioData.stats[p].pageViews);
    });
  });
});

describe("dream-guest search mapping", () => {
  it("builds display hits and drops rows with no usable name", () => {
    const hits = mapProfileHits([
      { id: "a", first_name: "Lex", last_name: "Fridman", x_handle: "@lexfridman", image_url: "u", x_follower_count: 4409035 },
      { id: "b", first_name: null, last_name: null, x_handle: "@ghost" },
    ]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ name: "Lex Fridman", handle: "@lexfridman", followers: 4409035 });
  });

  it("formats follower counts compactly", () => {
    expect(formatFollowers(4409035)).toBe("4.4M");
    expect(formatFollowers(356144)).toBe("356.1K");
    expect(formatFollowers(412)).toBe("412");
  });
});

describe("buildTailoredStudioData", () => {
  const NOMS = [nomination({ votes_count: 1185 })];

  it("with real nominations: real board, derived stats, widget rows agree with the board", () => {
    const data = buildTailoredStudioData(studioData, { ...PAYLOAD_NO_NOMS, nominations: NOMS }, null, NOW);
    expect(data.guests.every((g) => g.isReal)).toBe(true);
    expect(data.podcast.hostName).toBe("Jeffrey Chernick");
    expect(data.otherPodcasts).toEqual([]);
    const widgetSourceVotes = data.guests.reduce(
      (a, g) => a + g.voteSources.filter((r) => r.label === WIDGET_SOURCE_LABEL).reduce((x, r) => x + r.votes, 0),
      0
    );
    expect(data.widgetDomains.reduce((a, d) => a + d.votes, 0)).toBe(widgetSourceVotes);
    expect(data.widgetSnippet).toContain(PROD_PODCAST.slug);
  });

  it("with no nominations: the demo board and its matching demo stats stay", () => {
    const data = buildTailoredStudioData(studioData, PAYLOAD_NO_NOMS, null, NOW);
    expect(data.guests).toBe(studioData.guests);
    expect(data.stats).toBe(studioData.stats);
    // …but the demo widget hosts are re-homed onto the show's own domain.
    expect(data.widgetDomains.every((d) => d.host.includes("jeffreychernick.com"))).toBe(true);
    expect(data.widgetDomains.reduce((a, d) => a + d.votes, 0)).toBe(
      studioData.widgetDomains.reduce((a, d) => a + d.votes, 0)
    );
  });

  it("identity: name, slug, artwork, tagline, hero and episodes are the prod show's", () => {
    const data = buildTailoredStudioData(studioData, PAYLOAD_NO_NOMS, null, NOW);
    expect(data.podcast.name).toBe("High Five Energy Founders");
    expect(data.podcast.slug).toBe(PROD_PODCAST.slug);
    expect(data.podcast.imageUrl).toBe(PROD_PODCAST.image_url);
    expect(data.podcast.tagline).toBe("7 episodes");
    expect(data.heroTitle).toBe("Help Jeffrey pick the next guest");
    expect(data.heroDescription.length).toBeGreaterThan(0);
    expect(data.episodes[0]).toMatchObject({
      dateLabel: "Jun 30, 2026",
      duration: "1h 03m",
      guestName: "Eric Salwan",
      transcribed: false,
    });
  });

  it("hostName param overrides prod's host everywhere the wizard reads", () => {
    const data = buildTailoredStudioData(studioData, PAYLOAD_NO_NOMS, "Ada Lovelace", NOW);
    expect(data.podcast.hostName).toBe("Ada Lovelace");
    expect(data.heroTitle).toBe("Help Ada pick the next guest");
  });

  it("prod hero_title wins over the derived one", () => {
    const payload = { ...PAYLOAD_NO_NOMS, podcast: { ...PROD_PODCAST, hero_title: "Bring the next icon on" } };
    expect(buildTailoredStudioData(studioData, payload, null, NOW).heroTitle).toBe("Bring the next icon on");
  });

  it("generated copy holds the register: no em dashes, no exclamation marks", () => {
    const data = buildTailoredStudioData(studioData, { ...PAYLOAD_NO_NOMS, nominations: NOMS }, null, NOW);
    const copy = [
      data.heroTitle,
      data.podcast.tagline,
      ...data.shareAssets.flatMap((a) => [a.body, ...a.variants]),
    ].join("\n");
    expect(copy).not.toMatch(/—/);
    expect(copy).not.toMatch(/!/);
    for (const a of data.shareAssets) {
      expect(a.body).toContain(PROD_PODCAST.slug);
    }
  });
});
