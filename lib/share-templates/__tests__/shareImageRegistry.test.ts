import {
  SHARE_IMAGES,
  SHARE_IMAGE_KEYS,
  SHARE_PAGES,
  SHARE_PAGES_LIST,
  SHARE_IMAGE_CACHE_SECONDS,
  composerImagePath,
  ogImageSteps,
  parseSeoDefault,
  parseShareToken,
  seoDefaultChoices,
  shareImageEntry,
  shareImagePath,
  shareImageToken,
  shareImagesOf,
  shareLinkToken,
  storedShareImageRequests,
  type ShareImageKey,
  type ShareImageRequest,
} from "../registry";
import { BUILD, buildShareImage, type NominationFanFacts, type ShareFactsByPage } from "../builders";
import { DRAW } from "../render";
import { CANDIDATE_KINDS } from "../shared/types";
import { PROD_SNAPSHOT } from "../fixtures/prodSnapshot";

const FACTS: ShareFactsByPage = {
  nomination: { card: PROD_SNAPSHOT.nomination },
  podcast: { card: PROD_SNAPSHOT.podcast },
  speaker: { card: PROD_SNAPSHOT.speaker, momentum: PROD_SNAPSHOT.speakerMomentum },
  episode: { moment: { episodeTitle: "Episode", podcastName: "Show", artworkUrl: null, seconds: 754 } },
  poll: { card: { question: "Who next?", subject: null, room: null, options: ["A", "B"], votes: 3 } },
};
const FAN: NominationFanFacts = { fan: { name: "Jo", imageUrl: null }, comment: "Yes", voterNumber: 7, pledge: { amountCents: 2500, beneficiary: null }, boostAmountCents: 1000 };

describe("the registry", () => {
  it("every entry has a builder that builds its own template, and every template has a draw function", () => {
    for (const key of SHARE_IMAGE_KEYS) {
      expect(typeof BUILD[key]).toBe("function");
      const page = SHARE_IMAGES[key].page;
      const item = buildShareImage(key, FACTS[page] as never, FAN);
      expect([key, item.kind]).toEqual([key, SHARE_IMAGES[key].template]);
      expect(typeof DRAW[item.kind]).toBe("function");
    }
  });

  it("every template is a registry entry's (no template outside the one list)", () => {
    const named = new Set<string>(SHARE_IMAGE_KEYS.map((k) => SHARE_IMAGES[k].template));
    expect(CANDIDATE_KINDS.filter((k) => !named.has(k))).toEqual([]);
  });

  it("codes are two lowercase letters, unique per page, never a custom slot; preview entries have none", () => {
    for (const page of SHARE_PAGES_LIST) {
      const codes = shareImagesOf(page)
        .map((k) => shareImageEntry(k))
        .filter((e) => e.role !== "preview")
        .map((e) => e.code);
      expect(codes.every((c) => typeof c === "string" && /^[a-z]{2}$/.test(c) && !/^c[1-9]$/.test(c))).toBe(true);
      expect(new Set(codes).size).toBe(codes.length);
    }
    for (const key of SHARE_IMAGE_KEYS) {
      const e = shareImageEntry(key);
      if (e.role === "preview") expect(e.code).toBeUndefined();
    }
  });

  it("each page's default is an og entry of that page, and fan entries are owner-only", () => {
    for (const page of SHARE_PAGES_LIST) {
      const e = shareImageEntry(SHARE_PAGES[page].defaultImage);
      expect([page, e.page, e.role]).toEqual([page, page, "og"]);
    }
    for (const key of SHARE_IMAGE_KEYS) if (SHARE_IMAGES[key].scope === "fan") expect(shareImageEntry(key).ownerOnly).toBe(true);
  });

  it("every entry carries a size-independent alt text naming its subject", () => {
    for (const key of SHARE_IMAGE_KEYS) {
      const alt = shareImageEntry(key).alt({ guest: "G", podcast: "P", episode: "E", poll: "Q" });
      expect(alt.length).toBeGreaterThan(5);
    }
  });
});

describe("tokens and ?t=", () => {
  const nom = { page: "nomination" as const, ids: { podcast: "jre", person: "michael-saylor" } };

  it("round-trips every stored entry's token in both themes", () => {
    for (const image of shareImagesOf("nomination", { role: ["og", "link"] })) {
      const e = shareImageEntry(image);
      for (const theme of e.dark ? (["light", "dark"] as const) : (["light"] as const)) {
        const token = shareImageToken({ image, theme, fan: "maya-chen-3f2a1b", param: "maya-chen-3f2a1b" })!;
        expect(parseShareToken("nomination", token)).toMatchObject({ kind: "image", image, theme });
      }
    }
  });

  it("addresses a catalyst's card by the nomination's slugs and their profile slug, and their page's og chain asks for it first", () => {
    const ref = { page: "nomination" as const, ids: { podcast: "lex-fridman-podcast", person: "sam-altman-d3a002" } };
    const req = { ref, image: "nomination.catalyst-card" as const, param: "nora-quinn-d3c001" };
    expect(shareImageToken(req)).toBe("ck-nora-quinn-d3c001");
    expect(shareImagePath(req)).toBe("share/nomination/lex-fridman-podcast/sam-altman-d3a002/ck-nora-quinn-d3c001.jpg");
    expect(shareImageToken({ ...req, param: undefined })).toBeNull();
    expect(parseShareToken("nomination", "ck-nora-quinn-d3c001")).toMatchObject({ image: "nomination.catalyst-card", param: "nora-quinn-d3c001" });
    expect(parseShareToken("nomination", "ckd-nora-quinn-d3c001")).toBeNull(); // no dark twin
    expect(ogImageSteps("nomination", { t: "ck-nora-quinn-d3c001" })[0]).toEqual({ image: { image: "nomination.catalyst-card", theme: "light", fan: undefined, param: "nora-quinn-d3c001" } });
  });

  it("names nothing the registry does not store: unknown codes, preview entries, dark on a light-only entry, a fan code without its slug", () => {
    expect(parseShareToken("nomination", "sc")).toBeNull();
    expect(parseShareToken("nomination", "pd")).toBeNull();
    expect(parseShareToken("nomination", "a3f8b2c1")).toBeNull();
    expect(parseShareToken("nomination", "boost-abc")).toBeNull();
    expect(parseShareToken("nomination", "fvd-abc")).toBeNull();
    expect(parseShareToken("nomination", "fp")).toBeNull();
    expect(parseShareToken("nomination", "gd-abc")).toBeNull();
    expect(parseShareToken("nomination", "c3")).toEqual({ kind: "custom", slot: 3 });
    expect(parseShareToken("podcast", "pd")).toBeNull(); // podcast pages read no ?t=
    expect(parseShareToken("podcast", "c1")).toBeNull();
  });

  it("reads an episode's ?t= as the moment's seconds", () => {
    expect(parseShareToken("episode", "754")).toMatchObject({ image: "episode.moment", param: "754" });
    expect(parseShareToken("episode", "1m2s")).toBeNull();
  });

  it("a link carries no ?t= for the page default, and the action's token otherwise", () => {
    expect(shareLinkToken({ ref: nom, image: "nomination.default" })).toBeNull();
    expect(shareLinkToken({ ref: nom, image: "nomination.default", theme: "dark" })).toBe("gdd");
    expect(shareLinkToken({ ref: nom, image: "nomination.hype" })).toBe("gh");
    // A fan's profile slug keeps its hyphens (nothing is stripped to make a slug).
    expect(shareLinkToken({ ref: nom, image: "nomination.pledge-cause", fan: " Maya-Chen-3f2a1b " })).toBe("fp-maya-chen-3f2a1b");
    expect(shareLinkToken({ ref: nom, image: "nomination.pledge-cause", fan: "maya chen!" })).toBeNull();
    expect(shareLinkToken({ ref: { page: "podcast", ids: { podcast: "jre" } }, image: "podcast.default" })).toBeNull();
    expect(shareLinkToken({ ref: { page: "episode", ids: { podcast: "jre", episode: "e1" } }, image: "episode.moment", param: "754" })).toBe("754");
  });

  it("only og page entries (and custom slots on nomination) can be the SEO default", () => {
    expect(parseSeoDefault("nomination", "gh")).toMatchObject({ image: "nomination.hype", theme: "light" });
    expect(parseSeoDefault("nomination", "ghd")).toMatchObject({ image: "nomination.hype", theme: "dark" });
    expect(parseSeoDefault("nomination", "gm")).toBeNull();
    expect(parseSeoDefault("podcast", "c2")).toBeNull();
    expect(parseSeoDefault("podcast", "pc")).toBeNull();
    expect(seoDefaultChoices("podcast").map((c) => c.token)).toEqual(["pd", "pdd"]);
  });
});

describe("storage keys", () => {
  const req: ShareImageRequest = { ref: { page: "nomination", ids: { podcast: "JRE", person: "Michael-Saylor" } }, image: "nomination.hype", theme: "dark" };

  it("is deterministic: the page's slug folder and the token, nothing else", () => {
    expect(shareImagePath(req)).toBe("share/nomination/jre/michael-saylor/ghd.jpg");
    expect(shareImagePath(req)).toBe(shareImagePath({ ...req }));
    expect(shareImagePath({ ref: { page: "episode", ids: { podcast: "jre", episode: "E1" } }, image: "episode.moment", param: "754" })).toBe("share/episode/jre/e1/em-754.jpg");
    expect(shareImagePath({ ...req, image: "nomination.voter", theme: "light", fan: "maya-chen-3f2a1b" })).toBe("share/nomination/jre/michael-saylor/fv-maya-chen-3f2a1b.jpg");
    expect(composerImagePath({ ref: { page: "podcast", ids: { podcast: "jre" } }, image: "podcast.leaderboard" })).toBe("share/hub/composer/podcast/jre/podcast.leaderboard.light.jpg");
  });

  it("refuses a preview entry, a missing fan or a missing slug", () => {
    expect(shareImagePath({ ...req, image: "nomination.voices" as ShareImageKey })).toBeNull();
    expect(shareImagePath({ ...req, image: "nomination.voter" })).toBeNull();
    expect(shareImagePath({ ...req, ref: { page: "nomination", ids: { podcast: "jre", person: "" } } })).toBeNull();
  });

  it("serves with the page tiers' five-minute cache", () => {
    expect(SHARE_IMAGE_CACHE_SECONDS).toBe(300);
  });

  it("lists a page's stored images in both themes for the hub", () => {
    const list = storedShareImageRequests({ page: "podcast", ids: { podcast: "x" } });
    expect(list.map((r) => `${r.image}:${r.theme}`)).toEqual(["podcast.default:light", "podcast.default:dark"]);
  });
});

describe("the og:image chain", () => {
  it("is ?t=, then the SEO default, then the hero slot, then the page default", () => {
    expect(ogImageSteps("nomination", { t: "gh", seoDefault: "c2", heroSlot: 1 })).toEqual([
      { image: { image: "nomination.hype", theme: "light", fan: undefined, param: undefined } },
      { customSlot: 2 },
      { customSlot: 1 },
      { image: { image: "nomination.default", theme: "light" } },
    ]);
    expect(ogImageSteps("podcast", { t: "pd", seoDefault: "pdd" })).toEqual([
      { image: { image: "podcast.default", theme: "dark", fan: undefined, param: undefined } },
      { image: { image: "podcast.default", theme: "light" } },
    ]);
    expect(ogImageSteps("episode", {})).toEqual([]);
  });
});
