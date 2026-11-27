import { studioData } from "../data";
import {
  formatCount, formatUsd, HOT_TOPIC_UPVOTES, milestoneProgress,
} from "../studioLogic";

/**
 * The seed data's arithmetic, machine-checked.
 *
 * Every figure this studio shows is derived from, or must agree with, another
 * figure on the same screen: the stat cards restate what the guest board sums
 * to, the fan table's money columns restate the pledge summary, the impact
 * report splits a total across the causes that are actually selected. A
 * mismatch is invisible to a reader and fatal to the demo's credibility, so
 * none of it is checked by eye (team gotcha g65).
 *
 * These figures are deliberately identical to the v2 studio's, because both
 * prototypes describe the same show. If you rescale one, rescale both.
 */

const { activity, causes, checklist, fans, guests, pledges, shareAssets, stats, topics } = studioData;

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

const namedFans = fans.filter((f) => !f.isAnonymous);
const fanNames = new Set(fans.map((f) => f.name));
const guestNames = new Set(guests.map((g) => g.name));

describe("identity", () => {
  it("is the real WeAreLATech show, hosted by Espree Devora", () => {
    expect(studioData.podcast.name).toBe(
      "WeAreLATech Los Angeles Startups Podcast, hosted by Espree Devora"
    );
    expect(studioData.podcast.hostName).toBe("Espree Devora");
    // The onboarding welcome derives "Welcome to dLogos, Espree." from this
    // rather than hardcoding it, so the first name has to be the first word.
    expect(studioData.podcast.hostName.split(" ")[0]).toBe("Espree");
    expect(studioData.podcast.slug).toBe(
      "wearelatech-los-angeles-startups-podcast-hosted-by-espree-devora-af961d1d"
    );
    expect(studioData.podcast.shortName).toBe("WeAreLATech");
  });

  it("carries no trace of the show this prototype was first built against", () => {
    const blob = JSON.stringify(studioData);
    for (const stale of ["Rich Roll", "richroll", "Attia", "Huberman", "Goggins", "Dauwalter", "Pollan", "Kipchoge", "megaphone"]) {
      expect(blob).not.toContain(stale);
    }
  });

  it("routes every guest at the show's real page, since these nominations do not exist", () => {
    const publicUrl = `https://dlogos.xyz/podcasts/${studioData.podcast.slug}`;
    for (const g of guests) {
      expect(g.nominationUrl).toBe(publicUrl);
      // Real people, invented demand: never a hotlinked headshot, always the
      // "demo" chip.
      expect(g.isReal).toBe(false);
      expect(g.imageUrl).toBeNull();
    }
    expect(studioData.widgetSnippet).toContain(studioData.podcast.slug);
  });

  it("states the fan base and the request count in the tagline it renders", () => {
    expect(studioData.podcast.tagline).toContain(formatCount(studioData.totalFans));
    expect(studioData.podcast.tagline).toContain(`${guests.length} guest requests`);
    // 600 is a real prod fact about the feed, not a count of the ten episodes
    // baked in here.
    expect(studioData.podcast.tagline).toContain("600 episodes");
  });
});

describe("votes reconcile across the board, the stat cards and the fan table", () => {
  const lifetimeVotes = sum(guests.map((g) => g.votes));

  it("the guest board sums to 2,400 lifetime votes", () => {
    expect(lifetimeVotes).toBe(2400);
  });

  it("the 90d window plus the one before it accounts for every vote ever cast", () => {
    const prior = stats["90d"].votes - stats["90d"].votesDelta;
    expect(stats["90d"].votes + prior).toBe(lifetimeVotes);
  });

  it("this week's guest votes are exactly the 7d stat card, and last week's explain its delta", () => {
    expect(sum(guests.map((g) => g.votesThisWeek))).toBe(stats["7d"].votes);
    const priorWeek = sum(guests.map((g) => g.votesTrend[6] ?? 0));
    expect(stats["7d"].votes - priorWeek).toBe(stats["7d"].votesDelta);
  });

  it("the last four trend buckets are the 30d stat card, and the four before it the delta", () => {
    const last4 = sum(guests.map((g) => sum(g.votesTrend.slice(4))));
    const prior4 = sum(guests.map((g) => sum(g.votesTrend.slice(0, 4))));
    expect(last4).toBe(stats["30d"].votes);
    expect(last4 - prior4).toBe(stats["30d"].votesDelta);
  });

  it("the fan table's votes column sums to the same 2,400", () => {
    expect(sum(fans.map((f) => f.votes))).toBe(lifetimeVotes);
  });

  it("no named fan votes more often than there are nominations to vote on", () => {
    // One vote per nomination per person. The anonymous row is an aggregate of
    // ~4,189 people, so the cap does not apply to it.
    for (const f of namedFans) expect(f.votes).toBeLessThanOrEqual(guests.length);
  });
});

describe("each guest's sparkline is internally honest", () => {
  it.each(guests.map((g) => [g.name, g] as const))("%s", (_name, g) => {
    expect(g.votesTrend).toHaveLength(8);
    // Never falls, rather than strictly rises: at this scale a request can sit
    // flat for a week without that reading as decline.
    for (let i = 1; i < g.votesTrend.length; i += 1) {
      expect(g.votesTrend[i]).toBeGreaterThanOrEqual(g.votesTrend[i - 1] as number);
    }
    expect(g.votesTrend[g.votesTrend.length - 1]).toBe(g.votesThisWeek);
    // Eight weeks of a longer-running request cannot exceed its lifetime total.
    expect(sum(g.votesTrend)).toBeLessThan(g.votes);
  });
});

describe("money reconciles between the fan table and the pledge summary", () => {
  it("the boosts column is the charged total", () => {
    expect(sum(fans.map((f) => f.boostsCents))).toBe(pledges.chargedCents);
  });

  it("the pledges column is the committed total", () => {
    expect(sum(fans.map((f) => f.pledgesCents))).toBe(pledges.committedCents);
  });

  it("the 90d pledged stat card is the same committed total", () => {
    expect(stats["90d"].pledgedCents).toBe(pledges.committedCents);
  });

  it("the impact report's headline is pledged plus charged", () => {
    // PledgesTab renders formatUsd(committed + charged) as "what fans have put
    // behind conversations".
    expect(formatUsd(pledges.committedCents + pledges.chargedCents)).toBe("$7,420");
  });

  it("backers cannot outnumber the fan base", () => {
    expect(pledges.backers).toBeLessThan(studioData.totalFans);
  });
});

describe("every window is growing, and faster the closer you look", () => {
  const windows = [
    { key: "7d", days: 7 },
    { key: "30d", days: 30 },
    { key: "90d", days: 90 },
  ] as const;

  it("no delta is flat or negative", () => {
    for (const { key } of windows) {
      const s = stats[key];
      expect(s.votesDelta).toBeGreaterThan(0);
      expect(s.newFansDelta).toBeGreaterThan(0);
      expect(s.pageViewsDelta).toBeGreaterThan(0);
      expect(s.pledgedCentsDelta).toBeGreaterThan(0);
    }
  });

  it("the daily rate rises as the window shortens, so dividing by the window still reads as growth", () => {
    const metrics = ["votes", "newFans", "pageViews", "pledgedCents"] as const;
    for (const m of metrics) {
      const rates = windows.map((w) => stats[w.key][m] / w.days);
      expect(rates[0]).toBeGreaterThan(rates[1] as number);
      expect(rates[1]).toBeGreaterThan(rates[2] as number);
    }
  });
});

describe("the milestone ladder demos mid-climb", () => {
  it("sits a quarter of the way from the $5,000 rung to $10,000", () => {
    const p = milestoneProgress(pledges.committedCents, studioData.milestones);
    expect(p.current?.thresholdCents).toBe(500000);
    expect(p.next?.thresholdCents).toBe(1000000);
    expect(p.pctToNext).toBe(25);
  });

  it("every rung is reachable rather than decorative", () => {
    const top = studioData.milestones[studioData.milestones.length - 1];
    expect(top?.thresholdCents).toBeLessThan(pledges.committedCents * 2);
  });
});

describe("causes and the impact report", () => {
  it("every selected cause exists", () => {
    const ids = new Set(causes.map((c) => c.id));
    for (const id of studioData.selectedCauseIds) expect(ids.has(id)).toBe(true);
  });

  it("what has been distributed divides evenly across them, so the cards sum to the headline", () => {
    // PledgesTab splits releasedCents evenly and hands any remainder to the
    // first card. A clean division means no card is a cent out.
    const parts = studioData.selectedCauseIds.length;
    expect(parts).toBeGreaterThan(0);
    expect(pledges.releasedCents % parts).toBe(0);
    expect((pledges.releasedCents / parts) * parts).toBe(pledges.releasedCents);
    expect(formatUsd(pledges.releasedCents / parts)).toBe("$170");
  });

  it("the setup checklist quotes the amount actually distributed", () => {
    const share = checklist.find((c) => c.id === "c5");
    expect(share?.detail).toContain(formatUsd(pledges.releasedCents));
  });

  it("cannot have distributed more than has been charged", () => {
    expect(pledges.releasedCents).toBeLessThanOrEqual(pledges.chargedCents);
  });
});

describe("topics", () => {
  it("every topic pinned to a guest names one on the board", () => {
    for (const t of topics) {
      if (t.guestName !== null) expect(guestNames.has(t.guestName)).toBe(true);
    }
  });

  it("every voter shown is a fan in the table", () => {
    for (const t of topics) for (const v of t.voters) expect(fanNames.has(v)).toBe(true);
  });

  it("no topic out-upvotes the votes its own nomination has", () => {
    for (const t of topics) {
      if (t.guestName === null) continue;
      const g = guests.find((x) => x.name === t.guestName);
      expect(t.upvotes).toBeLessThanOrEqual(g?.votes ?? 0);
    }
  });

  it("the hot-question bar flags some open questions without flagging them all", () => {
    const open = topics.filter((t) => t.state === "normal");
    const hot = open.filter((t) => t.upvotes >= HOT_TOPIC_UPVOTES);
    expect(hot.length).toBeGreaterThan(0);
    expect(hot.length).toBeLessThan(open.length);
  });
});

describe("guests, fans and activity describe the same people", () => {
  it("every top voter shown on a guest is a fan in the table", () => {
    for (const g of guests) for (const v of g.topVoters) expect(fanNames.has(v)).toBe(true);
  });

  it("every activity row names a fan by first name and last initial", () => {
    const abbreviations = new Set(
      namedFans.map((f) => {
        const [first, last] = f.name.split(" ");
        return `${first} ${(last ?? "").charAt(0)}.`;
      })
    );
    for (const row of activity) {
      const matched = Array.from(abbreviations).some((a) => row.text.startsWith(a));
      expect(matched).toBe(true);
    }
  });

  it("every guest an activity row mentions is on the board", () => {
    const mentions = activity.filter((a) => a.kind === "vote" || a.kind === "pledge");
    for (const row of mentions) {
      const matched = Array.from(guestNames).some((n) => row.text.includes(n));
      expect(matched).toBe(true);
    }
  });
});

describe("the share kit quotes figures that are on this page", () => {
  const byId = (id: string) => shareAssets.find((a) => a.id === id)?.body ?? "";

  it("names the top-voted request in the vote push", () => {
    const top = [...guests].sort((a, b) => b.votes - a.votes)[0];
    expect(byId("sa3")).toContain(top?.name);
  });

  it("quotes the real vote and request totals in the thank-you post", () => {
    expect(byId("sa4")).toContain(formatCount(sum(guests.map((g) => g.votes))));
    expect(byId("sa4")).toContain(`${guests.length} guest requests`);
  });

  it("announces the scheduled guest with its real vote count", () => {
    const scheduled = guests.find((g) => g.status === "scheduled");
    expect(scheduled).toBeDefined();
    expect(byId("sa5")).toContain(scheduled?.name);
    expect(byId("sa5")).toContain(String(scheduled?.votes));
  });

  it("points every asset at this show's page", () => {
    for (const a of shareAssets) expect(a.body).toContain(studioData.podcast.slug);
  });
});

describe("the guest pipeline demos every state", () => {
  it("covers all four statuses, so no tab of the guest board is empty", () => {
    const statuses = new Set(guests.map((g) => g.status));
    expect(Array.from(statuses).sort()).toEqual(["appeared", "contacted", "new", "scheduled"]);
  });

  it("leaves some dossiers ungenerated, so the empty state is reachable", () => {
    expect(guests.some((g) => g.dossier === null)).toBe(true);
    expect(guests.some((g) => g.dossier !== null)).toBe(true);
  });
});
