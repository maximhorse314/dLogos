import { studioData as d } from "../data";
import {
  averageRuntimeMinutes,
  engagementBreakdown,
  fanForActor,
  formatCount,
  formatUsd,
  releasesByCause,
  TIER_DISCOUNT_PCT,
  totalReleased,
  totalRuntimeMinutes,
  transcriptionQuote,
  voteTrendSummary,
  widgetDomainRows,
  widgetTraffic,
  WIDGET_SOURCE_LABEL,
} from "../studioLogic";
import { BRAND_ATOM_IDS, TOOL_MARKS } from "../IntegrationsTab";
import { ALL_STUDIO_TAB_IDS, STUDIO_TAB_IDS } from "../types";

/**
 * The seed data's arithmetic, asserted rather than trusted.
 *
 * Every figure on the Pledges and Topics tabs is either derived from these
 * rows or printed next to something that is, so a reader who adds a column has
 * to find it correct (g65). Hand-checking that after each edit does not scale;
 * this suite is the check.
 */

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

describe("campaign money", () => {
  it("sums EXACTLY to the pledge summary", () => {
    expect(sum(d.campaigns.map((c) => c.committedCents))).toBe(d.pledges.committedCents);
    expect(sum(d.campaigns.map((c) => c.chargedCents))).toBe(d.pledges.chargedCents);
  });

  it("covers what the NAMED fans put into each nomination", () => {
    // The named rows are a lower bound: the rest of every campaign is the
    // anonymous aggregate, which carries no detail rows. A campaign below its
    // own named total would be falsifiable from the Fans tab.
    const floor = (pick: "pledgeDetails" | "boostDetails") => {
      const out = new Map<string, number>();
      for (const f of d.fans) for (const row of f[pick]) {
        out.set(row.nomination, (out.get(row.nomination) ?? 0) + row.amountCents);
      }
      return out;
    };
    const pledged = floor("pledgeDetails");
    const boosted = floor("boostDetails");

    for (const c of d.campaigns) {
      expect(c.committedCents).toBeGreaterThanOrEqual(pledged.get(c.guestName) ?? 0);
      expect(c.chargedCents).toBeGreaterThanOrEqual(boosted.get(c.guestName) ?? 0);
    }
    // And no fan detail row names a nomination with no campaign of its own.
    const names = new Set(d.campaigns.map((c) => c.guestName));
    const mentioned = Array.from(pledged.keys()).concat(Array.from(boosted.keys()));
    for (const key of mentioned) expect(names.has(key)).toBe(true);
  });

  it("names a real guest on every row", () => {
    for (const c of d.campaigns) {
      const g = d.guests.find((x) => x.id === c.guestId);
      expect(g).toBeDefined();
      expect(g?.name).toBe(c.guestName);
    }
    expect(d.campaigns).toHaveLength(d.guests.length);
  });
});

describe("impressions", () => {
  it("splits the 90 day page views between the show page and the nomination pages", () => {
    const campaignViews = sum(d.campaigns.map((c) => c.pageViews));
    expect(campaignViews + d.socialImpressions.podcastPageViews).toBe(d.stats["90d"].pageViews);
  });

  it("keeps tagged posts under the number of shares that could have produced them", () => {
    expect(d.socialImpressions.taggedPosts).toBeLessThanOrEqual(d.stats["90d"].shares);
  });
});

describe("impact report", () => {
  it("releases exactly what the summary says has been released", () => {
    expect(totalReleased(d.impactMoments)).toBe(d.pledges.releasedCents);
    expect(sum(releasesByCause(d.impactMoments).map((r) => r.cents))).toBe(d.pledges.releasedCents);
  });

  it("releases only to causes that exist", () => {
    const ids = new Set(d.causes.map((c) => c.id));
    for (const r of releasesByCause(d.impactMoments)) expect(ids.has(r.causeId)).toBe(true);
  });

  it("quotes only figures that appear elsewhere in the data", () => {
    // The cards are written to be posted verbatim, so every number in them has
    // to survive a reader checking it against the rest of the page.
    const bodies = d.impactCards.map((c) => c.body).join(" ");
    expect(bodies).toContain(formatCount(d.totalFans));
    expect(bodies).toContain(formatCount(d.pledges.backers));
    expect(bodies).toContain(formatUsd(d.pledges.committedCents));
    expect(bodies).toContain(formatUsd(d.pledges.releasedCents));
    expect(bodies).toContain(formatCount(sum(d.guests.map((g) => g.votes))));
    const dubin = d.guests.find((g) => g.name === "Michael Dubin");
    expect(bodies).toContain(formatCount(dubin?.votes ?? -1));
  });

  it("keeps the timeline's quoted figures true", () => {
    const detail = d.impactMoments.map((m) => `${m.title} ${m.detail}`).join(" ");
    expect(detail).toContain(formatCount(d.pledges.backers));
    expect(detail).toContain(formatUsd(d.pledges.releasedCents));
    const spiegel = d.campaigns.find((c) => c.guestId === "g-spiegel");
    expect(detail).toContain(formatUsd(spiegel?.committedCents ?? -1));
    // "Ten guest requests" is a claim about the board's size.
    expect(d.guests).toHaveLength(10);
  });
});

describe("causes", () => {
  it("bounds what the orgs' posts claim to have driven", () => {
    const posts = d.causes.flatMap((c) => c.posts);
    expect(sum(posts.map((p) => p.newFans))).toBeLessThan(d.stats["90d"].newFans);
    expect(sum(posts.map((p) => p.visitors))).toBeLessThan(d.stats["90d"].pageViews);
    expect(sum(posts.map((p) => p.pledgedCents))).toBeLessThan(d.pledges.committedCents);
  });

  it("references a real nomination on every post", () => {
    const names = new Set(d.guests.map((g) => g.name));
    for (const c of d.causes) for (const p of c.posts) expect(names.has(p.campaign)).toBe(true);
  });

  it("starts with a selection that is inside the cap and points at real causes", () => {
    const ids = new Set(d.causes.map((c) => c.id));
    expect(d.selectedCauseIds.length).toBeGreaterThan(0);
    expect(d.selectedCauseIds.length).toBeLessThanOrEqual(3);
    for (const id of d.selectedCauseIds) expect(ids.has(id)).toBe(true);
  });
});

/**
 * The partner logos are other organisations' brands sitting on a screen about
 * where a host's money goes, so the bar is higher than "renders": every row
 * has to be traceable to the every.org directory the app already pays through.
 * A fabricated charity would be indistinguishable from a real one on screen —
 * these assertions are the only thing standing between the two.
 */
describe("every.org partner orgs", () => {
  const allOrgs = [
    ...d.causes.flatMap((c) => c.orgs),
    ...d.beneficiaryDirectory.flatMap((b) => b.orgs),
  ];

  it("lists some, or the screen has nothing to prove", () => {
    expect(allOrgs.length).toBeGreaterThanOrEqual(10);
  });

  it("points every org at its every.org profile", () => {
    for (const o of allOrgs) {
      expect(o.url).toMatch(/^https:\/\/www\.every\.org\/[a-z0-9-]+$/);
      expect(o.name.trim()).not.toBe("");
    }
  });

  it("serves every logo from every.org's own Cloudinary account", () => {
    // The account segment is what makes this an every.org asset rather than
    // any image we happened to point at; the size segment is what stops a
    // 24px thumbnail being stretched across a retina mark.
    for (const o of allOrgs) {
      expect(o.logoUrl).toMatch(
        /^https:\/\/res\.cloudinary\.com\/everydotorg\/image\/upload\/[^"]*w_96[^"]*\/(profile_pics|faja_profile)\/[a-z0-9]+$/
      );
    }
  });

  it("never lists the same organisation twice inside one cause", () => {
    for (const c of d.causes) {
      expect(new Set(c.orgs.map((o) => o.url)).size).toBe(c.orgs.length);
    }
  });
});

describe("milestones", () => {
  it("attaches every per-nomination rung to a real campaign", () => {
    const ids = new Set(d.campaigns.map((c) => c.guestId));
    for (const m of d.milestones) if (m.nominationId) expect(ids.has(m.nominationId)).toBe(true);
  });

  it("keeps a nomination's rungs within reach of that nomination's own money", () => {
    // A $75,000 rung on a request sitting at $900 is not a goal.
    for (const m of d.milestones) {
      if (!m.nominationId) continue;
      const c = d.campaigns.find((x) => x.guestId === m.nominationId);
      expect(m.thresholdCents).toBeLessThanOrEqual((c?.committedCents ?? 0) * 3);
    }
  });

  it("leaves the show-wide ladder mid-climb", () => {
    const showWide = d.milestones.filter((m) => m.nominationId === null);
    expect(showWide.some((m) => m.thresholdCents <= d.pledges.committedCents)).toBe(true);
    expect(showWide.some((m) => m.thresholdCents > d.pledges.committedCents)).toBe(true);
  });
});

describe("topics", () => {
  it("shows no more comments than it claims to have, and no louder ones", () => {
    for (const t of d.topics) {
      expect(t.discussion.length).toBeLessThanOrEqual(t.comments);
      for (const c of t.discussion) expect(c.upvotes).toBeLessThanOrEqual(t.upvotes);
    }
  });

  it("targets a real guest whenever it names one", () => {
    const names = new Set(d.guests.map((g) => g.name));
    for (const t of d.topics) {
      if (t.target.kind === "host") expect(t.target.name).toBeNull();
      else expect(names.has(t.target.name ?? "")).toBe(true);
    }
  });

  it("aims a booked guest's questions at the guest and an open request's at the nomination", () => {
    // The whole restructure rests on this: "ask this person" and "this
    // campaign is collecting questions" are different jobs.
    for (const t of d.topics) {
      if (t.target.kind === "host") continue;
      const g = d.guests.find((x) => x.name === t.target.name);
      const booked = g?.status === "scheduled" || g?.status === "appeared";
      expect(t.target.kind).toBe(booked ? "guest" : "nomination");
    }
  });

  it("keeps the hand-written insight's claims about the board true", () => {
    // The Topics summary reads `topicsInsight` out verbatim. It asserts that
    // the two most upvoted rows are QUESTIONS and that the loudest STATEMENT is
    // on the page; both are checkable, and both silently stopped being true the
    // last time this show's data changed under a sentence left in a component.
    const ranked = [...d.topics].sort((a, b) => b.upvotes - a.upvotes);
    expect(ranked.slice(0, 2).map((t) => t.type)).toEqual(["question", "question"]);
    const loudestStatement = ranked.find((t) => t.type === "statement");
    expect(loudestStatement).toBeDefined();
    expect(loudestStatement?.state).not.toBe("hidden");
    expect(d.topicsInsight.length).toBeGreaterThan(80);
  });

  it("covers all three targets, so every filter pill has rows behind it", () => {
    for (const kind of ["host", "guest", "nomination"] as const) {
      expect(d.topics.filter((t) => t.target.kind === kind && t.state !== "hidden").length)
        .toBeGreaterThan(0);
    }
  });
});

describe("clips", () => {
  it("leaves exactly one clip readable and locks the rest", () => {
    // The blur is the product: one real result, the rest held back.
    expect(d.clips.filter((c) => !c.premium)).toHaveLength(1);
    expect(d.clips.filter((c) => c.premium).length).toBeGreaterThanOrEqual(3);
  });

  it("hangs every clip off a real episode", () => {
    const ids = new Set(d.episodes.map((e) => e.id));
    for (const c of d.clips) expect(ids.has(c.episodeId)).toBe(true);
    for (const c of d.clipIdeas) expect(ids.has(c.episodeId)).toBe(true);
  });

  it("describes moments rather than quoting them", () => {
    // A fabricated quotation attributed to a real guest is the one thing this
    // prototype must not ship, so no clip text may contain quote marks.
    for (const c of d.clips) {
      expect(c.moment).not.toMatch(/["“”]/);
    }
  });
});

describe("episode speaker links", () => {
  it("links only to pages that exist, and only on dlogos.xyz", () => {
    for (const e of d.episodes) {
      if (e.guestProfileUrl === null) continue;
      expect(e.guestName).not.toBeNull();
      expect(e.guestProfileUrl).toMatch(/^https:\/\/dlogos\.xyz\/profiles\/[a-z0-9-]+$/);
    }
  });

  it("links nobody, because none of this show's guests has a dLogos profile", () => {
    // Checked 2026-08-04 against GET /api/v2/profiles/search: not one of the
    // ten episode guests resolves to a profile, so any link would 404. Without
    // this the rule above passes vacuously and a fabricated link could slip in.
    expect(d.episodes.every((e) => e.guestProfileUrl === null)).toBe(true);
  });

  it("never links a solo episode", () => {
    for (const e of d.episodes) if (e.guestName === null) expect(e.guestProfileUrl).toBeNull();
  });
});

describe("amplify", () => {
  it("prices every placement and keeps the derived-reach row present", () => {
    for (const p of d.placements) expect(p.priceCents).toBeGreaterThan(0);
    expect(d.placements.some((p) => p.id === "pl-boost")).toBe(true);
  });

  it("keeps platform-wide demand separate from this show's own board", () => {
    // A hot guest who is also an open request here would double-count in the
    // reader's head: two different vote figures for one name.
    const board = new Set(d.guests.map((g) => g.name));
    for (const h of d.hotGuests) expect(board.has(h.name)).toBe(false);
  });
});

describe("network", () => {
  it("keeps overlap inside a percentage", () => {
    for (const p of d.peerPodcasts) {
      expect(p.overlapPct).toBeGreaterThan(0);
      expect(p.overlapPct).toBeLessThanOrEqual(100);
    }
  });
});

describe("notifications", () => {
  it("sends every row somewhere real", () => {
    // ALL tabs: a notice may legitimately point at a section v4 does not
    // currently show, and the id must still be a real one.
    const tabs = new Set(ALL_STUDIO_TAB_IDS);
    for (const n of d.inbound) expect(tabs.has(n.targetTab)).toBe(true);
  });

  it("quotes figures the rest of the studio agrees with", () => {
    const text = d.inbound.map((n) => `${n.title} ${n.detail}`).join(" ");
    const ho = d.guests.find((g) => g.name === "Eva Ho");
    expect(text).toContain(formatCount(ho?.votes ?? -1));
    expect(text).toContain(formatUsd(d.pledges.committedCents));
    expect(text).toContain(formatUsd(d.pledges.releasedCents));
    const hottest = [...d.topics].sort((a, b) => b.upvotes - a.upvotes)[0];
    expect(text).toContain(formatCount(hottest?.upvotes ?? -1));
  });

  it("uses only tokens the composer can resolve", () => {
    const allowed = new Set(["podcast", "guest", "votes", "url"]);
    for (const t of d.pushTemplates) {
      const tokens = (t.body.match(/\{\{(\w+)\}\}/g) ?? []).map((x) => x.slice(2, -2));
      for (const token of tokens) expect(allowed.has(token)).toBe(true);
    }
  });
});

describe("sponsors", () => {
  it("references real nominations in every relationship column", () => {
    const names = new Set(d.guests.map((g) => g.name));
    for (const s of d.sponsors) {
      for (const list of [s.relationship.supported, s.relationship.considering, s.relationship.invited]) {
        for (const n of list) expect(names.has(n)).toBe(true);
      }
    }
  });

  it("runs only on surfaces that exist", () => {
    const surfaces = new Set(["Podcast page", ...d.guests.map((g) => g.name)]);
    for (const s of d.sponsors) for (const surface of s.surfaces) expect(surfaces.has(surface)).toBe(true);
  });

  it("never lists the same nomination as both supported and merely invited", () => {
    for (const s of d.sponsors) {
      const supported = new Set(s.relationship.supported);
      for (const n of [...s.relationship.considering, ...s.relationship.invited]) {
        expect(supported.has(n)).toBe(false);
      }
    }
  });
});

/* ── Round 2 data ──────────────────────────────────────────────────────── */

describe("guest question trends", () => {
  it("plots the same eight weekly buckets as the votes", () => {
    // The drawer's chart puts both series on one axis of time; different
    // lengths would silently plot two different periods against each other.
    for (const g of d.guests) {
      expect(g.questionsTrend).toHaveLength(g.votesTrend.length);
    }
  });

  it("never claims more questions in a week than votes", () => {
    // You cannot file a question on a request without arriving at it.
    for (const g of d.guests) {
      g.questionsTrend.forEach((q, i) => {
        expect(q).toBeLessThanOrEqual(g.votesTrend[i] ?? 0);
      });
    }
  });

  it("ends no lower than it starts, matching the rising votes beside it", () => {
    for (const g of d.guests) {
      const first = g.questionsTrend[0] ?? 0;
      const last = g.questionsTrend[g.questionsTrend.length - 1] ?? 0;
      expect(last).toBeGreaterThanOrEqual(first);
    }
  });
});

describe("integrations", () => {
  it("gives every row a category the tab renders", () => {
    const known = new Set(["Hosting", "Listening", "Social", "Outreach", "Records"]);
    for (const i of d.integrations) expect(known.has(i.category)).toBe(true);
  });

  it("has unique ids and names, so a connect can't toggle two rows", () => {
    expect(new Set(d.integrations.map((i) => i.id)).size).toBe(d.integrations.length);
    const names = d.integrations.map((i) => i.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("ships with both states present, so the tab is never all one thing", () => {
    const on = d.integrations.filter((i) => i.connected).length;
    expect(on).toBeGreaterThan(0);
    expect(on).toBeLessThan(d.integrations.length);
  });

  it("marks connected exactly the tools the rest of the file already implies", () => {
    // Simplecast hosts the real feed, the show really is on Apple and Spotify,
    // and X / Instagram / YouTube are its three verified socialLinks. Anything
    // else claiming to be connected would be an invented integration.
    const connected = d.integrations.filter((i) => i.connected).map((i) => i.name).sort();
    expect(connected).toEqual(["Apple Podcasts", "Instagram", "Simplecast", "Spotify", "X", "YouTube"]);
    const socialPlatforms = d.socialLinks.map((s) => s.platform);
    for (const name of ["X", "Instagram", "YouTube", "Apple Podcasts"]) {
      expect(socialPlatforms).toContain(name);
    }
  });

  it("gives every tool a platform mark", () => {
    // ToolMark falls back to initials so a new row can never render blank,
    // but a fallback nobody notices is how the grid ends up half-lettered.
    for (const i of d.integrations) expect(TOOL_MARKS[i.id]).toBeDefined();
  });

  it("keeps the brand-atom list a subset of the marks it inks", () => {
    // BRAND_ATOM_IDS drives `fill-current`, which is REQUIRED by the house
    // atoms and BREAKS lucide's stroked icons — an id in neither map, or in
    // the wrong one, renders a gold blob or an invisible mark.
    for (const id of Array.from(BRAND_ATOM_IDS)) expect(TOOL_MARKS[id]).toBeDefined();
  });
});

describe("the beneficiary directory", () => {
  it("never offers a cause the show already carries", () => {
    const taken = new Set(d.causes.map((c) => c.name.toLowerCase()));
    // The three that overlap `suggestedCauses` are pointers into this
    // directory, which is fine; a duplicate of an ADOPTED cause is not.
    const dupes = d.beneficiaryDirectory.filter((o) => taken.has(o.name.toLowerCase()));
    expect(dupes).toEqual([]);
  });

  it("has unique ids and names", () => {
    expect(new Set(d.beneficiaryDirectory.map((o) => o.id)).size).toBe(d.beneficiaryDirectory.length);
    const names = d.beneficiaryDirectory.map((o) => o.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("carries enough rows for search to be worth opening", () => {
    expect(d.beneficiaryDirectory.length).toBeGreaterThanOrEqual(10);
    for (const o of d.beneficiaryDirectory) expect(o.mission.length).toBeGreaterThan(10);
  });
});

describe("video asks", () => {
  it("names only people who are real rows in the fan list", () => {
    // The perk ledger and the CRM cannot be allowed to disagree about who exists.
    const byId = new Map(d.fans.map((f) => [f.id, f.name]));
    for (const v of d.videoAsks) {
      expect(byId.get(v.fanId)).toBe(v.name);
    }
  });

  it("keeps delivery and the perk consistent", () => {
    for (const v of d.videoAsks) {
      // A perk cannot be owed or sent for a video nobody recorded.
      if (!v.delivered) {
        expect(v.perk).toBe("not earned");
        expect(v.deliveredOn).toBeNull();
      } else {
        expect(v.deliveredOn).not.toBeNull();
        expect(["owed", "sent"]).toContain(v.perk);
      }
    }
  });

  it("shows both an outstanding and a settled case", () => {
    // The tracker exists to surface what is owed; a set with nothing owed
    // would make the modal look decorative.
    expect(d.videoAsks.some((v) => v.perk === "owed")).toBe(true);
    expect(d.videoAsks.some((v) => v.perk === "sent")).toBe(true);
    expect(d.videoAsks.some((v) => !v.delivered)).toBe(true);
  });
});

describe("wall of love", () => {
  it("quotes people who are in the fan list", () => {
    const names = new Set(d.fans.map((f) => f.name));
    for (const p of d.wallPosts) expect(names.has(p.author)).toBe(true);
  });

  it("only uses platforms the card can render a mark for", () => {
    for (const p of d.wallPosts) expect(["X", "Instagram", "YouTube"]).toContain(p.platform);
  });

  it("carries a drafted reply for every post, so Respond is never empty", () => {
    for (const p of d.wallPosts) {
      expect(p.suggestedReply.trim().length).toBeGreaterThan(20);
      // A reply that just repeats the post back is not a reply.
      expect(p.suggestedReply).not.toBe(p.text);
    }
  });
});

describe("suggested messages", () => {
  it("names fans who exist, with a date the history list can show", () => {
    const byId = new Map(d.fans.map((f) => [f.id, f.name]));
    for (const m of d.suggestedMessages) {
      expect(byId.get(m.fanId)).toBe(m.fanName);
      expect(m.dateLabel.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("the go-to-market plan", () => {
  it("orders the timeline from the run-up to the live moment", () => {
    expect(d.gtmTimeline.map((t) => t.when)).toEqual([
      "T-4 weeks", "T-2 weeks", "Launch week", "Live",
    ]);
  });

  it("gives every catalyst a role and a reason", () => {
    for (const c of d.gtmCatalysts) {
      expect(c.role.trim().length).toBeGreaterThan(0);
      expect(c.why.trim().length).toBeGreaterThan(10);
    }
  });

  it("restates figures from the fan rows for the catalysts who are fans", () => {
    // Two of the five are real fans; their reasons must not invent numbers
    // that contradict the CRM.
    const renata = d.fans.find((f) => f.name === "Renata Cho");
    const grant = d.fans.find((f) => f.name === "Grant Mireles");
    const byName = new Map(d.gtmCatalysts.map((c) => [c.name, c.role]));
    expect(byName.get("Renata Cho")).toContain(String(renata?.shares));
    expect(byName.get("Grant Mireles")).toContain(formatUsd(grant?.boostsCents ?? 0));
  });
});

describe("share assets", () => {
  it("offers at least two more wordings per asset", () => {
    for (const a of d.shareAssets) expect(a.variants.length).toBeGreaterThanOrEqual(2);
  });

  it("never repeats a wording within one asset", () => {
    for (const a of d.shareAssets) {
      const pool = [a.body, ...a.variants];
      expect(new Set(pool).size).toBe(pool.length);
    }
  });
});

describe("sponsor activity", () => {
  it("names sponsors that exist on the sponsors tab", () => {
    const known = new Set(d.sponsors.map((s) => s.name));
    const rows = d.activity.filter((a) => a.kind === "sponsor");
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(known.has(r.actor)).toBe(true);
  });

  it("gives the Sponsors filter pill enough rows to be worth having", () => {
    expect(d.activity.filter((a) => a.kind === "sponsor").length).toBeGreaterThanOrEqual(2);
  });
});

describe("money vocabulary", () => {
  it("says distributed, never released, in anything a host reads", () => {
    // One term per concept (docs/german-copy.md). The field name stays
    // releasedCents; the words on screen do not.
    const prose = [
      ...d.moneyFaq.flatMap((f) => [f.question, ...f.answer]),
      ...d.impactCards.map((c) => c.body),
      ...d.impactMoments.flatMap((m) => [m.title, m.detail]),
      ...d.pushTemplates.map((t) => t.body),
      ...d.inbound.flatMap((n) => [n.title, n.detail]),
    ].join(" ");
    expect(prose).not.toMatch(/released/i);
    expect(prose).toMatch(/distributed/i);
  });
});

describe("FAQ copy", () => {
  it("never points at a surface beside it", () => {
    // Both documents render on their OWN tab now, so "the card above" is a
    // pointer at nothing — which is exactly what it became when the runtime
    // price card was cut and nothing failed. Position words are the tell.
    const answers = [...d.studioFaq, ...d.moneyFaq].flatMap((f) => f.answer).join(" ");
    expect(answers).not.toMatch(/\b(card|panel|section|chart|table) (above|below|beside)\b/i);
    expect(answers).not.toMatch(/\b(above|below) (shows|lists)\b/i);
  });
});

/* ── The scale itself ──────────────────────────────────────────────────── */

describe("the board's votes", () => {
  const lifetime = sum(d.guests.map((g) => g.votes));

  it("sums to what the 90 day window and the one before it add up to", () => {
    // stats["90d"].votes plus the prior 90 days (votes - delta) is the whole
    // history of the board, so the two cannot be tuned independently.
    const prior = d.stats["90d"].votes - d.stats["90d"].votesDelta;
    expect(d.stats["90d"].votes + prior).toBe(lifetime);
  });

  it("matches this week and the week before across the trend buckets", () => {
    expect(sum(d.guests.map((g) => g.votesThisWeek))).toBe(d.stats["7d"].votes);
    const priorWeek = sum(d.guests.map((g) => g.votesTrend[g.votesTrend.length - 2] ?? 0));
    expect(d.stats["7d"].votes - priorWeek).toBe(d.stats["7d"].votesDelta);
  });

  it("matches the 30 day window across the last four buckets", () => {
    const last4 = (g: (typeof d.guests)[number]) => g.votesTrend.slice(-4);
    const prior4 = (g: (typeof d.guests)[number]) => g.votesTrend.slice(-8, -4);
    expect(sum(d.guests.flatMap(last4))).toBe(d.stats["30d"].votes);
    expect(d.stats["30d"].votes - sum(d.guests.flatMap(prior4))).toBe(d.stats["30d"].votesDelta);
  });

  it("never falls week over week, ends on this week, and stays under the lifetime count", () => {
    for (const g of d.guests) {
      expect(g.votesTrend).toHaveLength(8);
      expect(g.votesTrend[g.votesTrend.length - 1]).toBe(g.votesThisWeek);
      for (let i = 1; i < g.votesTrend.length; i += 1) {
        expect(g.votesTrend[i] ?? 0).toBeGreaterThanOrEqual(g.votesTrend[i - 1] ?? 0);
      }
      expect(sum(g.votesTrend)).toBeLessThanOrEqual(g.votes);
    }
  });

  it("is the same number the fan rows account for", () => {
    expect(sum(d.fans.map((f) => f.votes))).toBe(lifetime);
  });
});

describe("every window", () => {
  const windows = ["7d", "30d", "90d"] as const;
  const days = { "7d": 7, "30d": 30, "90d": 90 } as const;
  const metrics = [
    "votes", "newFans", "pageViews", "pledgedCents", "shares", "topicsFiled",
    "transcripts", "sponsorIntros",
  ] as const;

  it("rises, and rises faster per day the shorter it gets", () => {
    // "Up and to the right" has to survive a reader dividing by the window;
    // a 30 day figure below three times the 7 day one would read as a slowdown
    // however positive the deltas look.
    for (const m of metrics) {
      for (const w of windows) expect(d.stats[w][`${m}Delta`]).toBeGreaterThan(0);
      const rate = (w: (typeof windows)[number]) => d.stats[w][m] / days[w];
      expect(rate("7d")).toBeGreaterThan(rate("30d"));
      expect(rate("30d")).toBeGreaterThan(rate("90d"));
    }
  });

  it("pledges the same total the summary claims", () => {
    expect(d.stats["90d"].pledgedCents).toBe(d.pledges.committedCents);
  });
});

describe("fan money", () => {
  it("sums EXACTLY to the pledge summary", () => {
    expect(sum(d.fans.map((f) => f.boostsCents))).toBe(d.pledges.chargedCents);
    expect(sum(d.fans.map((f) => f.pledgesCents))).toBe(d.pledges.committedCents);
  });

  it("gives every NAMED fan detail rows that add up to their own column", () => {
    // The drawer prints the rows under the total. A fan whose rows do not add
    // up is the one falsification a reader makes without leaving the screen.
    // The anonymous aggregate is the exception by design: it is thousands of
    // people rolled into one row and has no drawer to open.
    for (const f of d.fans) {
      if (f.isAnonymous) continue;
      expect(sum(f.pledgeDetails.map((r) => r.amountCents))).toBe(f.pledgesCents);
      expect(sum(f.boostDetails.map((r) => r.amountCents))).toBe(f.boostsCents);
    }
    const anon = d.fans.find((f) => f.isAnonymous);
    expect(anon?.pledgeDetails).toEqual([]);
    expect(anon?.boostDetails).toEqual([]);
  });

  it("caps a named fan at one vote per nomination", () => {
    for (const f of d.fans) {
      if (f.isAnonymous) continue;
      expect(f.votes).toBeLessThanOrEqual(d.guests.length);
    }
  });
});

describe("the identity line", () => {
  it("restates the fan count and the board size rather than a stale number", () => {
    expect(d.podcast.tagline).toContain(formatCount(d.totalFans));
    expect(d.podcast.tagline).toContain(String(d.guests.length));
  });

  it("keeps the short heading a shortening of the real name, not a second brand", () => {
    // The shell heading wears shortName. If it could say anything, the studio
    // would be free to display a show name prod has never heard of.
    for (const p of [d.podcast, ...d.otherPodcasts]) {
      if (p.shortName === null) continue;
      expect(p.name).toContain(p.shortName);
      expect(p.shortName.length).toBeLessThan(p.name.length);
    }
  });
});

describe("the engagement composite", () => {
  const breakdown = engagementBreakdown({
    votes: d.stats["90d"].votes,
    topics: d.stats["90d"].topicsFiled,
    pledges: d.pledges.backers,
    shares: d.stats["90d"].shares,
    fans: d.totalFans,
  });

  it("adds up to the score printed above it", () => {
    expect(sum(breakdown.parts.map((p) => p.points))).toBe(breakdown.score);
  });

  it("lands mid-ladder, so the next-tier row has something to say", () => {
    // At the top tier the "what moves this" row has no target and the card
    // reads as finished, which is the wrong demo for a show still climbing.
    expect(breakdown.next).not.toBeNull();
    expect(breakdown.pointsToNext).toBeGreaterThan(0);
    expect(TIER_DISCOUNT_PCT[breakdown.tier.id]).toBeGreaterThan(0);
  });
});

describe("transcription pricing", () => {
  it("is derived from the real episode runtimes, and its three figures reconcile", () => {
    const minutes = totalRuntimeMinutes(d.episodes);
    expect(minutes).toBeGreaterThan(0);
    expect(averageRuntimeMinutes(d.episodes)).toBe(Math.round(minutes / d.episodes.length));
    const quote = transcriptionQuote(averageRuntimeMinutes(d.episodes), 20);
    expect(quote.discountCents + quote.payCents).toBe(quote.listCents);
  });
});

/**
 * The vote curve IS the vote count.
 *
 * MomentumBand prints the summed buckets as the headline, so a period whose
 * curve and whose `stats.votes` disagree would put two different truths on one
 * panel. Asserting it here means editing either one without the other fails
 * loudly rather than shipping a panel that contradicts itself.
 */
describe("vote trend", () => {
  const PERIODS = ["7d", "30d", "90d"] as const;

  it.each(PERIODS)("%s buckets sum to that period's vote total", (p) => {
    expect(sum(d.voteTrend[p].buckets)).toBe(d.stats[p].votes);
  });

  it.each(PERIODS)("%s labels one bucket each", (p) => {
    const { buckets, bucketLabels } = d.voteTrend[p];
    expect(bucketLabels).toHaveLength(buckets.length);
    expect(buckets.every((v) => v > 0)).toBe(true);
  });

  it("summarises to the first maximum, so an equal bucket cannot move the marker", () => {
    const flat = { buckets: [5, 9, 9, 2], bucketLabels: ["a", "b", "c", "d"], bucketWord: "one day" };
    const s = voteTrendSummary(flat);
    expect(s.total).toBe(25);
    expect(s.peakIndex).toBe(1);
    expect(s.peakLabel).toBe("b");
    expect(s.firstLabel).toBe("a");
    expect(s.lastLabel).toBe("d");
  });

  it.each(PERIODS)("%s summary agrees with the printed total", (p) => {
    expect(voteTrendSummary(d.voteTrend[p]).total).toBe(d.stats[p].votes);
  });
});

/**
 * The activity feed's fan panel is only safe if the match is exact: two fans
 * sharing a first name must never swap emails.
 */
describe("fanForActor", () => {
  it("matches a real actor to their fan record", () => {
    const fan = fanForActor(d.fans, "Nina Alvarez");
    expect(fan?.name).toBe("Nina Alvarez");
  });

  it("is case- and whitespace-insensitive but never partial", () => {
    expect(fanForActor(d.fans, "  nina alvarez ")?.name).toBe("Nina Alvarez");
    expect(fanForActor(d.fans, "Nina")).toBeNull();
  });

  it("returns null for an actor who is not a fan", () => {
    expect(fanForActor(d.fans, "Rivian")).toBeNull();
    expect(fanForActor(d.fans, "")).toBeNull();
  });
});

/**
 * The vote-source breakdown IS the vote count: the panel prints the rows
 * under the same number the board shows, so a row set that sums to anything
 * else puts two truths in one drawer.
 */
describe("guest vote sources", () => {
  it.each(d.guests.map((g) => [g.name, g] as const))("%s sources sum to their votes", (_n, g) => {
    expect(sum(g.voteSources.map((s) => s.votes))).toBe(g.votes);
    expect(g.voteSources.every((s) => s.votes >= 0)).toBe(true);
  });
});

/**
 * The Fans rail and the Guest Requests rail both print a vote total, and they
 * are the SAME votes counted from two ends: once by who cast them, once by who
 * they were for. If the seed data ever drifts, one tab starts contradicting
 * the other with nothing on screen to explain it.
 */
describe("votes, counted from both ends", () => {
  it("adds the fan rows up to the same total as the guest board", () => {
    expect(sum(d.fans.map((f) => f.votes))).toBe(sum(d.guests.map((g) => g.votes)));
  });
});

/**
 * The vote widget's connected panel is a slice of the board, not a second set
 * of numbers. Its rows come from vote sources, which already sum to each
 * guest's total (asserted above), so this only has to hold that the slice
 * exists and stays inside the whole.
 */
describe("vote widget traffic", () => {
  const t = widgetTraffic(d.guests);

  it("reads a real channel off every request it names", () => {
    expect(t.byGuest.length).toBeGreaterThan(0);
    for (const row of t.byGuest) {
      const g = d.guests.find((x) => x.id === row.id);
      expect(g?.voteSources.some((s) => s.label === WIDGET_SOURCE_LABEL)).toBe(true);
      expect(row.votes).toBeLessThanOrEqual(g?.votes ?? 0);
    }
  });

  it("cannot claim more votes than the board has", () => {
    expect(t.votes).toBe(sum(t.byGuest.map((r) => r.votes)));
    expect(t.votes).toBeLessThan(t.totalVotes);
    expect(t.sharePct).toBeGreaterThan(0);
    expect(t.sharePct).toBeLessThan(100);
  });

  it("splits those same votes across the pages it runs on", () => {
    // The panel prints the total and the per-page split one above the other,
    // so a split that does not add up is visible to anyone who checks by eye.
    expect(sum(d.widgetDomains.map((w) => w.votes))).toBe(t.votes);
  });

  it("names bare hosts, never a scheme or a trailing slash", () => {
    for (const w of d.widgetDomains) {
      expect(w.host).not.toMatch(/^https?:\/\//);
      expect(w.host).not.toMatch(/\/$/);
      expect(w.host).toContain(".");
      expect(w.votes).toBeGreaterThan(0);
    }
    expect(new Set(d.widgetDomains.map((w) => w.host)).size).toBe(d.widgetDomains.length);
  });

  it("runs on the show's own site, not an invented one", () => {
    // socialLinks' Website entry is where the snippet would actually go; a
    // page on some other domain would be a claim about someone else's site.
    const site = d.socialLinks.find((s) => s.platform === "Website")?.url ?? "";
    const bare = site.replace(/^https?:\/\//, "").replace(/\/$/, "");
    for (const w of d.widgetDomains) expect(w.host).toContain(bare);
  });

  it("orders biggest first, deterministically", () => {
    const rows = widgetDomainRows(d.widgetDomains);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1]!.votes).toBeGreaterThanOrEqual(rows[i]!.votes);
    }
  });
});
