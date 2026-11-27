import { FEATURED_DOMAINS } from "@/constants/categories";
import {
  CATEGORY_OPTIONS,
  CATEGORY_POOL_SIZE,
  SPEAKER_CATEGORY_POOL_SIZE,
  RAIL_PAGE_SIZE,
  matchesDomain,
  showDomains,
  speakerDomains,
  kolToSpeaker,
  profileToSpeaker,
  podcastToShow,
  speakerAvatar,
  showArt,
  speakerDefaultsUrl,
  speakerSearchUrl,
  showDefaultsUrl,
  showSearchUrl,
  pairRowFor,
  pairStatusUrl,
  pairStatusFrom,
  unwrap,
  catalystResearchUrl,
  catalystResearchUrlFor,
  catalystsUrlFor,
  taggableCatalysts,
  withCatalystTags,
  type CatalystRow,
} from "../liveData";
import {
  dedupeByKey,
  nextRailPage,
  useSpeakerRail,
  RAIL_END_EVENT,
  RAIL_DOMAIN_EVENT,
} from "../useLiveRails";
import { img } from "../hooks";
import { createElement, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * The live rails' data layer. These assertions are about CLAIMS, not plumbing:
 * which numbers the rails are allowed to state, and which of two
 * non-interchangeable image paths a row takes.
 */
describe("liveData — speakers", () => {
  const KOL = {
    slug: "michael-saylor",
    x_handle: "@Saylor",
    first_name: "Michael",
    last_name: "Saylor",
    image_url: "https://example.com/saylor.jpg",
    votes_count: 1032,
    podcasts_count: 3,
  };

  it("keeps the real counts a defaults row carries", () => {
    const s = kolToSpeaker(KOL)!;
    expect(s.totalVotes).toBe(1032);
    expect(s.openCount).toBe(3);
    expect(s.name).toBe("Michael Saylor");
    expect(s.shortName).toBe("Michael");
  });

  it("is slug-first and normalises the handle to bare lowercase", () => {
    const s = kolToSpeaker(KOL)!;
    expect(s.key).toBe("michael-saylor");
    expect(s.slug).toBe("michael-saylor");
    expect(s.handle).toBe("saylor");
  });

  it("keys an X-less speaker on their slug, so they are still selectable", () => {
    const s = kolToSpeaker({ ...KOL, x_handle: null })!;
    expect(s.key).toBe("michael-saylor");
    expect(s.handle).toBeNull();
  });

  it("falls back to the handle as a key when there is no slug", () => {
    const s = kolToSpeaker({ ...KOL, slug: null })!;
    expect(s.key).toBe("saylor");
  });

  it("drops a row with no identifier at all rather than rendering an untappable tile", () => {
    expect(kolToSpeaker({ ...KOL, slug: null, x_handle: null })).toBeNull();
  });

  it("drops a row with no usable name", () => {
    expect(
      kolToSpeaker({ slug: "x", first_name: null, last_name: null, username: null })
    ).toBeNull();
  });

  /*
   * THE LOAD-BEARING ONE. /api/v2/profiles/search selects identity columns
   * only, so a searched person's counts are UNKNOWN. Collapsing that to 0
   * would have the rail state that a real person has no open nominations —
   * a claim about them nobody checked.
   */
  it("leaves a searched speaker's counts NULL, never zero", () => {
    const s = profileToSpeaker(KOL)!;
    expect(s.openCount).toBeNull();
    expect(s.totalVotes).toBeNull();
    expect(s.openCount).not.toBe(0);
    expect(s.totalVotes).not.toBe(0);
  });

  it("still resolves a searched speaker's identity and photo", () => {
    const s = profileToSpeaker(KOL)!;
    expect(s.key).toBe("michael-saylor");
    expect(s.imageUrl).not.toBe("");
  });
});

describe("liveData — shows", () => {
  const POD = {
    id: "9fdc3c7d-a1ff-4c8a-9604-d7ea285f858e",
    slug: "the-joe-rogan-experience",
    name: "The Joe Rogan Experience",
    image_url: "https://dlogos.xyz/api/image-proxy?url=art.jpg",
    nominations_count: 218,
    votes_count: 8494,
  };

  it("carries the podcast UUID, which is what retires the slug-to-id bridge", () => {
    expect(podcastToShow(POD)!.id).toBe(POD.id);
  });

  it("keeps real totals when the list branch supplies them", () => {
    expect(podcastToShow(POD)!.totals).toEqual({ nominations: 218, votes: 8494 });
  });

  /*
   * The search branch is Elasticsearch-backed and returns basic details only.
   * A show we have no totals for carries its name alone rather than a zero,
   * which is the rule the snapshot already followed.
   */
  it("leaves totals NULL when the search branch omits them", () => {
    const s = podcastToShow({ id: POD.id, slug: POD.slug, name: POD.name })!;
    expect(s.totals).toBeNull();
  });

  it("keeps a partial total as a known member beside an unknown one", () => {
    const s = podcastToShow({ ...POD, votes_count: null })!;
    expect(s.totals).toEqual({ nominations: 218, votes: null });
  });

  it("drops a row with no slug or no name", () => {
    expect(podcastToShow({ ...POD, slug: null })).toBeNull();
    expect(podcastToShow({ ...POD, name: "  " })).toBeNull();
  });
});

/*
 * Two image paths, not interchangeable (the g66/g67 class). profiles.image_url
 * is frequently a BARE FILENAME, so it must be resolved against the avatars
 * bucket before proxying; hand the proxy a filename and it 404s and the tile
 * falls back to initials, which looks exactly like "no photo". Podcast artwork
 * arrives already proxied, so proxying again proxies a proxy.
 */
describe("liveData — the two image paths", () => {
  const BARE = "robkingston_916927466702217216_CrG9cZ1R.jpg";

  /*
   * getAvatarImageUrl resolves a filename against the storage bucket, which
   * needs NEXT_PUBLIC_SUPABASE_URL. Jest does not set it, and without it the
   * resolve returns null — so the env is stubbed here to exercise the real
   * chain rather than mocking the helpers and testing nothing.
   */
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
  });
  afterAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
  });

  it("resolves a bare avatar filename BEFORE proxying it", () => {
    const viaSpeaker = speakerAvatar(BARE);
    expect(viaSpeaker).not.toBe("");
    expect(viaSpeaker).not.toBe(BARE);
    // It went through the avatars bucket, not straight to the proxy.
    expect(decodeURIComponent(viaSpeaker)).toContain("avatars");
    expect(decodeURIComponent(viaSpeaker)).toContain(BARE);
  });

  /*
   * The failure this prevents: a person's tile rendering another entity's placeholder (the
   * podcast banner) on a human face. img() now resolves a bare filename to the avatars bucket too.
   */
  it("never renders the podcast-artwork placeholder on a person", () => {
    expect(img(BARE)).not.toContain("podcast_banner");
    expect(speakerAvatar(BARE)).not.toContain("podcast_banner");
    expect(speakerAvatar(null)).not.toContain("podcast_banner");
  });

  it("returns an empty string for a missing photo, so the tile shows initials", () => {
    expect(speakerAvatar(null)).toBe("");
    expect(speakerAvatar("")).toBe("");
    expect(showArt(null)).toBe("");
  });

  it("passes already-proxied artwork through without proxying it twice", () => {
    const proxied = "https://dlogos.xyz/api/image-proxy?url=https%3A%2F%2Fcdn%2Fart.jpg";
    expect(showArt(proxied)).toContain("image-proxy");
    expect(showArt(proxied).match(/image-proxy/g)).toHaveLength(1);
  });
});

/*
 * Categories come from the real registry (constants/categories.ts) and from the
 * real values prod stores. Every fixture string below was observed on prod on
 * 2026-08-10 rather than invented: The Joe Rogan Experience carries
 * ["Film & Media", "Politics"] and the Dwarkesh Podcast carries
 * ["Artificial Intelligence", "Biotechnology"] — display LABELS written where
 * slugs belong, which is exactly the shape the normalizer exists to rescue.
 */
describe("liveData — real categories", () => {
  it("offers the registry's domains, not invented buckets", () => {
    const ids = CATEGORY_OPTIONS.map((o) => o.id);
    expect(ids).toContain("Technology");
    expect(ids).toContain("Politics");
    // Every option must be a real registry domain, or a pill could never match.
    ids.forEach((id) => expect(FEATURED_DOMAINS).toContain(id as never));
  });

  it("rescues stored LABELS into registry domains", () => {
    expect(showDomains(["Artificial Intelligence", "Biotechnology"])).toEqual(["Technology"]);
    expect(showDomains(["Politics"])).toEqual(["Politics"]);
  });

  it("accepts canonical slugs too, since the column holds both", () => {
    expect(showDomains(["ai", "politics"])).toEqual(["Technology", "Politics"]);
  });

  /*
   * "comedy" and "true crime" are real stored values with no registry home.
   * They are DROPPED rather than mapped onto a near-miss slug: misfiling a show
   * under a category it does not belong to is worse than not filing it, so a
   * show can legitimately carry no domain and appear under no pill.
   */
  it("drops off-registry values instead of misfiling them", () => {
    expect(showDomains(["comedy", "true crime"])).toEqual([]);
    expect(showDomains([])).toEqual([]);
    expect(showDomains(null)).toEqual([]);
    expect(showDomains("Technology")).toEqual([]);
  });

  it("deduplicates domains when several categories ladder to one", () => {
    expect(showDomains(["ai", "ml", "software", "robotics"])).toEqual(["Technology"]);
  });

  it("puts the real domains on the show a row maps to", () => {
    const jre = podcastToShow({
      id: "p1",
      slug: "the-joe-rogan-experience",
      name: "The Joe Rogan Experience",
      categories: ["Film & Media", "Politics"],
    })!;
    expect(jre.domains).toContain("Politics");
  });

  it("matches a show against a pill, and matches everything with no pill", () => {
    const show = podcastToShow({ id: "p", slug: "s", name: "N", categories: ["ai"] })!;
    expect(matchesDomain(show, "Technology")).toBe(true);
    expect(matchesDomain(show, "Politics")).toBe(false);
    expect(matchesDomain(show, null)).toBe(true);
    // A show with no recognised category appears under no pill, but still
    // appears when none is selected.
    const uncategorised = podcastToShow({ id: "p", slug: "s", name: "N", categories: ["comedy"] })!;
    expect(matchesDomain(uncategorised, "Technology")).toBe(false);
    expect(matchesDomain(uncategorised, null)).toBe(true);
  });

  /*
   * The pool size is what makes the filter honest. /api/v2/podcasts ignores
   * `category` on its list branch (only its search branch reads it — verified
   * against prod, where four different categories returned the identical four
   * podcasts), so filtering happens client-side and must run over more than one
   * page or it is just an arbitrary subset of page one.
   */
  it("pulls a real pool to filter, not a single page", () => {
    expect(CATEGORY_POOL_SIZE).toBeGreaterThanOrEqual(100);
    expect(showDefaultsUrl("trending", 1, CATEGORY_POOL_SIZE)).toContain("limit=100");
    expect(showDefaultsUrl("trending")).toContain("limit=12");
  });
});

/*
 * Speakers get the SAME category treatment as the shows — same normalizer,
 * same rescue, same refusal to misfile. profiles.categories carries the same
 * dirty mix as podcasts.categories, and the pill has to behave sanely against
 * the current reality that coverage is near-zero until the taxonomy seeding
 * backfill runs: no domains means no match under any pill, which is missing
 * data behaving correctly, not a bug.
 */
describe("liveData — speaker categories", () => {
  it("rescues stored LABELS into registry domains, same as the shows", () => {
    expect(speakerDomains(["Artificial Intelligence", "Biotechnology"])).toEqual(["Technology"]);
    expect(speakerDomains(["Politics"])).toEqual(["Politics"]);
  });

  it("drops off-registry values instead of misfiling a person", () => {
    expect(speakerDomains(["comedy", "true crime"])).toEqual([]);
    expect(speakerDomains(null)).toEqual([]);
    expect(speakerDomains(undefined)).toEqual([]);
  });

  it("puts the domains on the speaker a kols row maps to", () => {
    const s = kolToSpeaker({
      slug: "someone",
      first_name: "Some",
      last_name: "One",
      categories: ["ai", "Politics"],
    })!;
    expect(s.domains).toEqual(["Technology", "Politics"]);
  });

  it("matches a speaker against a pill, and everyone with no pill", () => {
    const s = kolToSpeaker({ slug: "a", first_name: "A", categories: ["ai"] })!;
    expect(matchesDomain(s, "Technology")).toBe(true);
    expect(matchesDomain(s, "Politics")).toBe(false);
    expect(matchesDomain(s, null)).toBe(true);
    // A row that never got domains (a web pick built in logic.ts, a search
    // row) matches nothing rather than throwing or matching everything.
    expect(matchesDomain({}, "Technology")).toBe(false);
    expect(matchesDomain({}, null)).toBe(true);
  });

  /*
   * The speaker pool is capped by the ENDPOINT, not by choice: /api/v2/kols
   * rejects limit > 50 (schemas/kol.ts), so fifty is the biggest honest pool
   * one request can pull for people. The assertion pins that the constant
   * never quietly exceeds what the route will accept.
   */
  it("pulls the biggest pool the kols endpoint allows", () => {
    expect(SPEAKER_CATEGORY_POOL_SIZE).toBe(50);
    expect(speakerDefaultsUrl("trending", 1, SPEAKER_CATEGORY_POOL_SIZE)).toContain("limit=50");
    expect(speakerDefaultsUrl("trending")).toContain("limit=12");
  });
});

/*
 * Pagination: every rail request carries its page, and the append logic knows
 * when to stop. The stop rules matter more than the go rule — both search
 * routes have Supabase fallback branches that take a limit but no offset, so
 * a route can answer page 2 with page 1's rows forever.
 */
describe("liveData — pagination", () => {
  it("carries the page on every branch's URL", () => {
    expect(speakerDefaultsUrl("trending", 2)).toContain("page=2");
    expect(speakerSearchUrl("naval", 3)).toContain("page=3");
    expect(showDefaultsUrl("trending", 2)).toContain("page=2");
    expect(showSearchUrl("rogan", 2)).toContain("page=2");
  });

  const page = (keys: string[], rawCount = keys.length) => ({
    items: keys.map((key) => ({ key })),
    rawCount,
  });
  const FULL = Array.from({ length: RAIL_PAGE_SIZE }, (_, i) => `s${i}`);

  it("asks for the next page after a full one", () => {
    const p1 = page(FULL);
    expect(nextRailPage(p1, [p1])).toBe(2);
  });

  it("stops on a short page, which is the server saying that is everything", () => {
    const p2 = page(["s12", "s13"]);
    expect(nextRailPage(p2, [page(FULL), p2])).toBeUndefined();
  });

  /*
   * A full page whose every key already arrived is a route replaying page
   * one. Asking again would loop on identical pages forever, with the rail
   * showing a permanent "Loading more" and appending nothing.
   */
  it("stops when a full page adds nothing new", () => {
    const replay = page(FULL);
    expect(nextRailPage(replay, [page(FULL), replay])).toBeUndefined();
  });

  it("counts fullness off the RAW reply, not the mapped rows", () => {
    // A full server page can map to fewer usable rows (dropped identifiers);
    // that still means there are more pages behind it.
    const p1 = page(["a", "b"], RAIL_PAGE_SIZE);
    expect(nextRailPage(p1, [p1])).toBe(2);
  });

  it("appends in order and keeps the first sighting of a drifted key", () => {
    const rows = [
      { key: "a", page: 1 },
      { key: "b", page: 1 },
      { key: "a", page: 2 },
      { key: "c", page: 2 },
    ];
    expect(dedupeByKey(rows)).toEqual([
      { key: "a", page: 1 },
      { key: "b", page: 1 },
      { key: "c", page: 2 },
    ]);
  });
});

describe("liveData — request shapes", () => {
  it("asks for a real window on trending, and lifetime on most", () => {
    expect(speakerDefaultsUrl("trending")).toContain("sort_by=votes_count_period");
    expect(speakerDefaultsUrl("most")).toContain("sort_by=votes_count");
    expect(showDefaultsUrl("trending")).toContain("sort_by=votes_count_period");
  });

  it("routes an @query to x_handle and a plain query to name", () => {
    expect(speakerSearchUrl("@naval")).toContain("x_handle=%40naval");
    expect(speakerSearchUrl("naval")).toContain("name=naval");
  });

  /*
   * skipAutoCreate is load-bearing: without it /api/v2/profiles/search
   * Apify-CREATES a profile for a handle-shaped query (j200), so a fan typing
   * in a search box would mint real rows as a side effect of looking.
   */
  it("never lets a search create a profile", () => {
    expect(speakerSearchUrl("@naval")).toContain("skipAutoCreate=true");
    expect(speakerSearchUrl("naval ravikant")).toContain("skipAutoCreate=true");
  });

  it("encodes a query with spaces and symbols", () => {
    expect(showSearchUrl("all-in podcast")).toContain("search=all-in%20podcast");
  });

  it("scopes the pair lookup to the chosen show and nominee", () => {
    const url = pairStatusUrl("pod-123", {
      key: "michael-saylor",
      slug: "michael-saylor",
      handle: "saylor",
      name: "Michael Saylor",
      shortName: "Michael",
      imageUrl: "",
      openCount: 3,
      totalVotes: 1032,
    });
    expect(url).toContain("/api/v2/podcasts/pod-123/nominations");
    /*
     * PREFIXED, because the route validates: a bare handle 400s ("X handle
     * must start with @"), which left every payoff stuck on "checking"
     * with a 400 underneath. Found live.
     */
    expect(url).toContain(`x_handle=${encodeURIComponent("@saylor")}`);
    expect(url).toContain("limit=1");
  });

  it("falls back to the slug in the pair lookup for an X-less speaker", () => {
    const url = pairStatusUrl("pod-123", {
      key: "jamie-lee-curtis",
      slug: "jamie-lee-curtis",
      handle: null,
      name: "Jamie Lee Curtis",
      shortName: "Jamie",
      imageUrl: "",
      openCount: null,
      totalVotes: null,
    });
    /*
     * No x_handle param at all: the route rejects slugs too (hyphens fail its
     * handle regex), so an X-less speaker's lookup fetches the board and the
     * caller matches the row by slug via pairRowFor.
     */
    expect(url).not.toContain("x_handle=");
    expect(url).toContain("limit=100");
  });

  it("matches an X-less speaker's row by slug out of the board", () => {
    const jamie = {
      key: "jamie-lee-curtis",
      slug: "jamie-lee-curtis",
      handle: null,
      name: "Jamie Lee Curtis",
      shortName: "Jamie",
      imageUrl: "",
      openCount: null,
      totalVotes: null,
    };
    const board = [
      { slug: "someone-else", votes_count: 50 },
      { slug: "jamie-lee-curtis", votes_count: 7 },
    ];
    expect(pairRowFor(board, jamie)).toEqual([{ slug: "jamie-lee-curtis", votes_count: 7 }]);
    // Not on the board = nobody has asked, an empty list, never a guess.
    expect(pairRowFor([{ slug: "someone-else" }], jamie)).toEqual([]);
    // With a handle the server filtered already; rows pass through untouched.
    expect(pairRowFor(board, { ...jamie, handle: "jamie" })).toBe(board);
  });
});

describe("liveData — pair status", () => {
  it("reads the real count off an existing nomination", () => {
    const status = pairStatusFrom([{ votes_count: 333 }], "/podcasts/a/guests/b");
    expect(status).toEqual({ exists: true, votes: 333, href: "/podcasts/a/guests/b" });
  });

  it("treats an empty list as nobody-has-asked-yet, with no page to link to", () => {
    expect(pairStatusFrom([], "/podcasts/a/guests/b")).toEqual({
      exists: false,
      votes: 0,
      href: null,
    });
  });

  it("does not invent a count when the row omits one", () => {
    expect(pairStatusFrom([{ votes_count: null }], null).votes).toBe(0);
  });
});

describe("liveData — envelope", () => {
  it("unwraps a successful envelope", () => {
    expect(unwrap<{ kols: number[] }>({ success: true, data: { kols: [1] } }, "speakers")).toEqual({
      kols: [1],
    });
  });

  /*
   * A failed request must never look like an empty result: an empty rail says
   * "no such speaker" and an empty pair lookup says "nobody has asked yet",
   * and both are answers this flow states out loud.
   */
  it("throws on a failure envelope, carrying the route's own message", () => {
    expect(() =>
      unwrap({ success: false, message: "Couldn't load speakers.", error: "E" }, "speakers")
    ).toThrow("Couldn't load speakers.");
    expect(() => unwrap({ success: true, data: null }, "speakers")).toThrow("Could not load speakers.");
    expect(() => unwrap(null, "shows")).toThrow("Could not load shows.");
  });
});

/*
 * The append end to end: the rail-end event (SelectRail's side of the window
 * bridge) reaches the hook, fetches page 2, and the flat array the callers
 * read grows in order with drifted rows deduped. The bridge exists because
 * PairStage sits between SelectRail and these hooks and could not be edited
 * this round — see useLiveRails.ts.
 */
describe("useSpeakerRail — page-2 append over the bridge", () => {
  const realFetch = global.fetch;
  let fetchMock: jest.Mock;

  /** Twelve rows per page; page 2 re-serves page 1's last row (rankings
   *  drift between requests), so the honest total after two pages is 23. */
  function mockPages(categoriesOf: (i: number) => string[] = () => []) {
    fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), "http://localhost");
      const page = Number(url.searchParams.get("page") ?? "1");
      const limit = Number(url.searchParams.get("limit") ?? "12");
      const start = (page - 1) * 11;
      const kols = Array.from({ length: limit }, (_, i) => ({
        slug: `speaker-${start + i}`,
        first_name: "Speaker",
        last_name: String(start + i),
        categories: categoriesOf(start + i),
      }));
      return { json: async () => ({ success: true, data: { kols } }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  }

  afterEach(() => {
    global.fetch = realFetch;
  });

  function makeWrapper() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const Wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    Wrapper.displayName = "TestQueryClientWrapper";
    return Wrapper;
  }

  it("appends page 2 on the rail-end event and dedupes the drifted row", async () => {
    mockPages();
    const { result } = renderHook(() => useSpeakerRail("trending", ""), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.data).toHaveLength(12));

    act(() => {
      window.dispatchEvent(new CustomEvent(RAIL_END_EVENT, { detail: { side: "speaker" } }));
    });

    // 12 + 12 with one overlap: the dup is dropped, first sighting kept.
    await waitFor(() => expect(result.current.data).toHaveLength(23));
    expect(result.current.data[11].key).toBe("speaker-11");
    expect(result.current.data.filter((s) => s.key === "speaker-11")).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("page=2");
  });

  it("ignores the OTHER rail's end event", async () => {
    mockPages();
    const { result } = renderHook(() => useSpeakerRail("trending", ""), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.data).toHaveLength(12));

    act(() => {
      window.dispatchEvent(new CustomEvent(RAIL_END_EVENT, { detail: { side: "show" } }));
    });
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("switches to the 50-row pool and filters when a domain arrives over the bridge", async () => {
    // Even rows carry a Technology-family category, odd rows nothing.
    mockPages((i) => (i % 2 === 0 ? ["ai"] : []));
    const { result } = renderHook(() => useSpeakerRail("trending", ""), {
      wrapper: makeWrapper(),
    });
    await waitFor(() => expect(result.current.data).toHaveLength(12));

    act(() => {
      window.dispatchEvent(
        new CustomEvent(RAIL_DOMAIN_EVENT, { detail: { side: "speaker", domain: "Technology" } })
      );
    });

    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("limit=50"))).toBe(true)
    );
    await waitFor(() => {
      const rows = result.current.data;
      expect(rows.length).toBeGreaterThan(0);
      rows.forEach((s) => expect(s.domains).toContain("Technology"));
    });
  });
});
describe("key catalysts -> tag pills", () => {
  describe("taggableCatalysts", () => {
    const linked = (id: string, x_handle: string | null, extra: Record<string, unknown> = {}) => ({
      id,
      name: `Row ${id}`,
      image_url: null,
      descriptor: "Bitcoin journalist",
      comment: "Has covered Saylor's treasury strategy.",
      profile: { id: `p-${id}`, slug: `slug-${id}`, first_name: "Pete", last_name: "Rizzo", x_handle, image_url: null, bio: "Editor.", x_follower_count: 180_000 },
      ...extra,
    });

    it("offers only catalysts linked to a profile with an X handle", () => {
      const out = taggableCatalysts([
        linked("a", "@pete_rizzo_"),
        linked("b", null),
        { id: "c", name: "Unlinked", image_url: null, social_links: [{ platform: "x", url: "https://x.com/unlinked" }] } as never,
      ]);
      expect(out.map((c) => c.id)).toEqual(["a"]);
    });

    it("carries the hover-card data from the profile and the row", () => {
      const [c] = taggableCatalysts([linked("a", "@pete_rizzo_")]);
      expect(c).toMatchObject({
        name: "Pete Rizzo",
        handle: "pete_rizzo_",
        bio: "Editor.",
        followers: 180_000,
        descriptor: "Bitcoin journalist",
        reason: "Has covered Saylor's treasury strategy.",
        profileSlug: "slug-a",
      });
    });

    it("offers one pill per person (the same profile on two rows)", () => {
      const twice = linked("b", "@x", { profile: { ...linked("a", "@x").profile } });
      expect(taggableCatalysts([linked("a", "@x"), twice])).toHaveLength(1);
    });

    // Seen on testnet 2026-09-28: X bios arrive with their t.co short links, which
    // read as noise in the hover card and say nothing about where they point.
    it("drops X short links from the bio and keeps the words", () => {
      const withBio = (bio: string) =>
        taggableCatalysts([linked("a", "@dwarkesh_sp", { profile: { ...linked("a", "@dwarkesh_sp").profile, bio } })])[0].bio;
      expect(withBio("Host of @dwarkeshpodcast https://t.co/3SXlu7fy6N https://t.co/4DPAxODFYi")).toBe("Host of @dwarkeshpodcast");
      expect(withBio("New book out now: https://t.co/hsDYf1xU9K Substack too.")).toBe("New book out now: Substack too.");
      expect(withBio("https://t.co/abc123 http://t.co/def456")).toBe("");
      expect(withBio("Writes at https://example.com daily.")).toBe("Writes at https://example.com daily.");
    });
  });

  // Spin and Swipe know a nomination by its podcast id and the guest's slug or
  // handle, not by a LiveSpeaker, so the URL is built from those two strings.
  describe("catalystsUrlFor / catalystResearchUrlFor", () => {
    it("builds from a podcast id and a slug or bare handle", () => {
      expect(catalystsUrlFor("pod-1", "michael-saylor-62a357")).toBe(
        "/api/v2/podcasts/pod-1/nominations/michael-saylor-62a357/catalysts",
      );
      expect(catalystsUrlFor("pod-1", "@saylor")).toBe("/api/v2/podcasts/pod-1/nominations/saylor/catalysts");
      expect(catalystResearchUrlFor("pod-1", "saylor")).toBe(
        "/api/v2/podcasts/pod-1/nominations/saylor/catalysts/research",
      );
    });

    it("is null without both halves", () => {
      expect(catalystsUrlFor("", "saylor")).toBeNull();
      expect(catalystsUrlFor("pod-1", "")).toBeNull();
      expect(catalystsUrlFor("pod-1", "@")).toBeNull();
      expect(catalystsUrlFor("pod-1", null)).toBeNull();
      expect(catalystResearchUrlFor(null, "saylor")).toBeNull();
    });
  });

  describe("catalystResearchUrl", () => {
    it("is the catalysts URL plus /research, and null for a web pick", () => {
      const speaker = { key: "k", slug: "michael-saylor-62a357", handle: "saylor" } as never;
      expect(catalystResearchUrl("pod-1", speaker)).toBe(
        "/api/v2/podcasts/pod-1/nominations/michael-saylor-62a357/catalysts/research",
      );
      expect(catalystResearchUrl("pod-1", { key: "web:x", slug: "", handle: "" } as never)).toBeNull();
    });
  });
    it("renders the profile photo through next/image, with no proxy (CLAUDE.md §3 rule 11)", () => {
      const [c] = taggableCatalysts([
        {
          id: "p",
          name: "Row",
          profile: { id: "pp", x_handle: "@naval", image_url: "https://pbs.twimg.com/profile_images/1/a.jpg" },
        },
      ]);
      expect(c.imageUrl).toBe(speakerAvatar("https://pbs.twimg.com/profile_images/1/a.jpg"));
      expect(c.imageUrl).toBe("https://pbs.twimg.com/profile_images/1/a.jpg");
    });

  describe("withCatalystTags", () => {
    const FOOTER = "Powered by @dlogosxyz";

    it("returns the message untouched when nothing is toggled", () => {
      expect(withCatalystTags("hello", [])).toBe("hello");
    });

    it("tags before the shared footer, so the cc reads as part of the fan's message", () => {
      const out = withCatalystTags(`Just voted for @x on Y.\n\n${FOOTER}`, ["vkhosla", "DrJimFan"]);
      expect(out).toBe(`Just voted for @x on Y.\n\ncc @vkhosla @DrJimFan\n\n${FOOTER}`);
    });

    it("appends at the end when the footer is absent", () => {
      expect(withCatalystTags("Just voted.", ["naval"])).toBe("Just voted.\n\ncc @naval");
    });

    it("never doubles an @ a caller already included", () => {
      expect(withCatalystTags("m", ["@naval"])).toBe("m\n\ncc @naval");
    });
  });
});
