import { SPIN_LANES } from "../../research/lanes";
import { CAUSES, LANE_CAUSES, causesFor } from "../causes";
import { pledgeCrowdFor } from "../crowd";
import { spinCards, spinShows, spinSpeakers } from "../data";
import {
  PLEDGE_HEADLINES,
  SHARE_HEADLINES,
  SUMMARY_LINES,
  SHARE_FOOTER,
  composeShareMessage,
  isTagged,
  nominationHref,
  parsePledge,
  pledgeLabel,
  pledgedCheer,
  sharePresets,
  shareUrl,
  summaryHeadline,
  tagsFor,
  toggleTag,
} from "../flowCopy";
import { resolveLandings, unchartedLanding } from "../spinLogic";
import handles from "@/lib/spin/pool/spinHandles.json";

const landings = resolveLandings(spinSpeakers, spinShows, spinCards);
const dario = landings.find((l) => l.speaker.key === "dario-amodei");
const jackpot = landings.find((l) => l.card.existing);
if (!dario || !jackpot) throw new Error("fixture pool changed");

describe("causes", () => {
  it("are real every.org records: a name, a logo, a profile, no duplicates", () => {
    expect(CAUSES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(CAUSES.map((c) => c.slug)).size).toBe(CAUSES.length);
    for (const c of CAUSES) {
      expect(c.name.length).toBeGreaterThan(2);
      expect(c.logoUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
      expect(c.profileUrl).toMatch(/^https:\/\/www\.every\.org\//);
      expect(c.line).not.toMatch(/[!—–]/);
      expect(c.line.split(" ").length).toBeLessThanOrEqual(10);
    }
  });

  it("every lane points at causes that exist", () => {
    const slugs = new Set(CAUSES.map((c) => c.slug));
    for (const lane of SPIN_LANES) {
      expect(LANE_CAUSES[lane]?.length ?? 0).toBeGreaterThan(0);
      for (const slug of LANE_CAUSES[lane]) expect(slugs.has(slug)).toBe(true);
    }
  });

  it("pre-selects the cause that fits the guest, then offers everything else once", () => {
    const list = causesFor(dario);
    expect(list[0].slug).toBe("centerforaisafety");
    expect(list).toHaveLength(CAUSES.length);
    expect(new Set(list.map((c) => c.slug)).size).toBe(CAUSES.length);
  });

  it("always has a cause, even for a pairing the machine made up", () => {
    for (const l of [...landings, unchartedLanding(spinSpeakers[3], spinShows[9])]) expect(causesFor(l)[0]).toBeTruthy();
  });
});

describe("pledge copy", () => {
  it("puts the amount in the button, whatever label the pairing draws", () => {
    for (const l of landings) expect(pledgeLabel(l.id, 25)).toContain("$25");
    expect(pledgeLabel(dario.id, 1500)).toContain("$1,500");
  });

  it("reads a typed amount as whole dollars inside the cap, or as nothing", () => {
    expect(parsePledge("40")).toBe(40);
    expect(parsePledge("$1,250")).toBe(1250);
    expect(parsePledge("12.9")).toBe(12);
    expect(parsePledge("0")).toBeNull();
    expect(parsePledge("abc")).toBeNull();
    expect(parsePledge("99999999")).toBeNull();
  });

  it("stays in register: the only exclamation mark anywhere is LFG!", () => {
    const all = [...PLEDGE_HEADLINES, ...SHARE_HEADLINES, ...SUMMARY_LINES, ...landings.map((l) => pledgedCheer(l.id)), ...landings.map((l) => pledgeLabel(l.id, 25))];
    expect(all.join(" ")).not.toMatch(/[—–]/);
    expect(all.filter((x) => x.includes("!")).every((x) => x === "LFG!")).toBe(true);
  });
});

describe("pledgeCrowdFor", () => {
  it("is the same sample room every time, mostly backing the cause on offer", () => {
    const names = causesFor(dario).map((c) => c.name);
    const a = pledgeCrowdFor(dario, names);
    expect(a).toEqual(pledgeCrowdFor(dario, names));
    expect(a.pledges.length).toBeGreaterThanOrEqual(8);
    expect(a.pledges.filter((p) => p.cause === names[0]).length).toBeGreaterThan(a.pledges.length / 2);
    expect(a.backers).toBeGreaterThanOrEqual(a.pledges.length);
    expect(a.total).toBeGreaterThan(0);
  });
});

describe("share", () => {
  it("leads with the pledge only when there is one", () => {
    expect(sharePresets(dario, 25, null).map((p) => p.key)).toEqual(["hype", "ask", "direct"]);
    const withWhy = sharePresets(dario, 25, 50, "  He should explain the scaling bet.  ");
    expect(withWhy.map((p) => p.key)).toEqual(["comment", "pledged", "hype", "ask", "direct"]);
    expect(withWhy[0]).toMatchObject({ label: "Your comment", body: "He should explain the scaling bet." });
    expect(sharePresets(dario, 25, null, "   ").map((p) => p.key)).toEqual(["hype", "ask", "direct"]);
    const withMoney = sharePresets(dario, 25, 50);
    expect(withMoney[0].key).toBe("pledged");
    expect(withMoney[0].body).toContain("$50");
  });

  it("names the pair in every preset and never claims a crowd of one", () => {
    for (const p of sharePresets(dario, 1, null)) {
      expect(p.body).toContain(dario.speaker.name);
      expect(p.body).toContain(dario.show.name);
      expect(p.body).not.toMatch(/\b1 of us\b/);
      expect(p.body).not.toMatch(/[—–]/);
    }
  });

  it("writes the whole post into the box: the words, a blank line, the tags, then the footer", () => {
    expect(composeShareMessage("Book it. ", [])).toBe(`Book it.\n\n${SHARE_FOOTER}`);
    expect(composeShareMessage("Book it.", ["lexfridman", "@DarioAmodei"])).toBe(`Book it.\n\n@lexfridman @DarioAmodei\n${SHARE_FOOTER}`);
    expect(SHARE_FOOTER).toBe("Powered by @dlogosxyz");
  });

  it("a tag goes into the message above the footer, and comes out again, leaving the rest as written", () => {
    const start = composeShareMessage("Book it.", []);
    const one = toggleTag(start, "lexfridman");
    expect(one).toBe(`Book it.\n\n@lexfridman\n${SHARE_FOOTER}`);
    const two = toggleTag(one, "DarioAmodei");
    expect(two).toBe(`Book it.\n\n@lexfridman @DarioAmodei\n${SHARE_FOOTER}`);
    expect(toggleTag(two, "lexfridman")).toBe(`Book it.\n\n@DarioAmodei\n${SHARE_FOOTER}`);
    expect(toggleTag(toggleTag(two, "lexfridman"), "DarioAmodei")).toBe(start);
  });

  it("reads what is tagged from the words themselves, so a hand-deleted @ turns its chip off", () => {
    const msg = composeShareMessage("Book it.", ["lexfridman"]);
    expect(isTagged(msg, "lexfridman")).toBe(true);
    expect(isTagged(msg, "LexFridman")).toBe(true);
    expect(isTagged(msg, "lex")).toBe(false);
    expect(isTagged(msg.replace("@lexfridman", ""), "lexfridman")).toBe(false);
    // A handle inside an email address is not a tag.
    expect(isTagged("write to me@lexfridman.com", "lexfridman")).toBe(false);
  });

  it("tags still land somewhere sensible after the fan edits the footer away", () => {
    expect(toggleTag("Book it.", "lexfridman")).toBe("Book it.\n\n@lexfridman");
    expect(toggleTag("Book it.\n\n@lexfridman", "DarioAmodei")).toBe("Book it.\n\n@lexfridman @DarioAmodei");
  });

  it("shares the nomination's own page, which the vote creates; only a pairing missing its ids falls back", () => {
    expect(shareUrl(jackpot)).toBe(`https://dlogos.xyz${jackpot.card.existing?.href}`);
    const fresh = unchartedLanding(spinSpeakers[0], spinShows[1]);
    expect(shareUrl(fresh)).toBe(`https://dlogos.xyz/podcasts/${spinShows[1].dlogosSlug}/guests/${spinSpeakers[0].dlogosSlug}`);
    expect(nominationHref(fresh)).toBe(`/podcasts/${spinShows[1].dlogosSlug}/guests/${spinSpeakers[0].dlogosSlug}`);
    expect(shareUrl({ ...fresh, speaker: { ...fresh.speaker, dlogosSlug: null } })).toBe("https://dlogos.xyz");
  });

  it("offers a researched card's own posts, which name the pair and stay in register", () => {
    const written = landings.filter((l) => l.card.share);
    for (const l of written) {
      const presets = sharePresets(l, 25, null);
      expect(presets.map((p) => p.body)).toEqual([l.card.share?.hype, l.card.share?.ask, l.card.share?.direct]);
      for (const p of presets) {
        expect(p.body.length).toBeLessThanOrEqual(240);
        expect(p.body).not.toMatch(/[—–!#]/);
      }
    }
  });

  it("only ever offers handles from the verified file or the person's own dLogos profile, shaped like handles, once each", () => {
    const known = new Set<string>();
    // A researched person was matched to their dLogos profile, whose X handle comes with them.
    spinSpeakers.forEach((s) => s.xHandle && known.add(s.xHandle.replace(/^@/, "").toLowerCase()));
    Object.values(handles.speakers as Record<string, { handle: string }>).forEach((s) => known.add(s.handle.toLowerCase()));
    Object.values(handles.shows as Record<string, { show: { handle: string } | null; host: { handle: string } | null }>).forEach((s) => {
      if (s.show) known.add(s.show.handle.toLowerCase());
      if (s.host) known.add(s.host.handle.toLowerCase());
    });
    for (const l of landings) {
      const tags = tagsFor(l);
      expect(new Set(tags.map((t) => t.handle.toLowerCase())).size).toBe(tags.length);
      for (const t of tags) {
        expect(known.has(t.handle.toLowerCase())).toBe(true);
        expect(t.handle).toMatch(/^[A-Za-z0-9_]{1,15}$/);
      }
    }
  });
});

describe("summaryHeadline", () => {
  it("counts conversations, singular and plural", () => {
    expect(summaryHeadline(1)).toBe("You shaped 1 conversation.");
    expect(summaryHeadline(12)).toBe("You shaped 12 conversations.");
  });
});
