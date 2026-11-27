import { CATEGORIES } from "@/constants/categories";
import type { SpinCard, SpinShow, SpinSpeaker } from "../../components/types";
import { ResearchCallError, callResearch, extractJson } from "../anthropic";
import { cleanCopy, displayName } from "../copy";
import { creationEnabled, ensureSpeaker, readOutcome } from "../create";
import { liveFace, wikipediaFace } from "../faces";
import { assembleCards, parseResearch, type Found, type PoolSnapshot, type RealNomination } from "../generate";
import { cleanLanes, isSpinLane, lanesForCategories } from "../lanes";
import { MIN_FOLLOWERS_BY_NAME, choosePerson, normalizeName, prodAvatarUrl } from "../prod";
import type { ResearchedPerson } from "../prompt";
import { EMPTY_STORED, STORED_CARD_LIMIT, appendStored, mergeStored, parseStored } from "../store";

const slugIn = (domain: string) => {
  const c = CATEGORIES.find((x) => x.domain === domain);
  if (!c) throw new Error(`no registry category in ${domain}`);
  return c.slug;
};

describe("lanes", () => {
  it("knows the seven lanes and nothing else", () => {
    expect(isSpinLane("comedy")).toBe(true);
    expect(isSpinLane("Comedy")).toBe(false);
    expect(isSpinLane(3)).toBe(false);
  });

  it("keeps only real lanes, once each, in the canonical order", () => {
    expect(cleanLanes(["politics", "sports", "nope", "sports", null])).toEqual(["sports", "politics"]);
    expect(cleanLanes(undefined)).toEqual([]);
  });

  it("reads lanes off real registry slugs, and drops slugs from outside the registry", () => {
    expect(lanesForCategories([slugIn("Sports"), slugIn("Technology")])).toEqual(["sports", "tech"]);
    expect(lanesForCategories(["not-a-real-slug"])).toEqual([]);
  });
});

describe("cleanCopy", () => {
  it("turns dashes into commas and squeezes spaces", () => {
    expect(cleanCopy("  Big  news — really  ")).toBe("Big news, really");
  });

  it("drops the exclamation marks a card cannot carry, and the quotes a model wraps copy in", () => {
    expect(cleanCopy("\"Book him!!\"", { exclaim: false })).toBe("Book him.");
    expect(cleanCopy("Book him!")).toBe("Book him!");
  });
});

describe("displayName", () => {
  it("drops the decorations X display names carry, and keeps real names whole", () => {
    expect(displayName("Marc Andreessen \u{1F1FA}\u{1F1F8}")).toBe("Marc Andreessen");
    expect(displayName("Andrew Schulz \u{1F451}HEZI")).toBe("Andrew Schulz");
    expect(displayName("Volodymyr Zelenskyy / Володимир Зеленський")).toBe("Volodymyr Zelenskyy");
    expect(displayName("Benjamin Netanyahu - בנימין נתניהו")).toBe("Benjamin Netanyahu");
    expect(displayName("Beyoncé Knowles-Carter")).toBe("Beyoncé Knowles-Carter");
    expect(displayName("Tom Segura AKA Mr. Ladybug")).toBe("Tom Segura");
    expect(displayName("DataRepublican (small r)")).toBe("DataRepublican");
    expect(displayName("Nigel Farage MP")).toBe("Nigel Farage MP");
    expect(displayName("Dr. Michio Kaku")).toBe("Dr. Michio Kaku");
    expect(displayName("Larry the Cable Guy")).toBe("Larry the Cable Guy");
  });
});

describe("choosePerson (who a researched name is on dLogos)", () => {
  const row = (over: Record<string, unknown>) => ({ id: "id", slug: "slug", first_name: "Serena", last_name: "Williams", x_handle: "@serenawilliams", image_url: "a.jpg", x_follower_count: 10_000_000, ...over });

  it("trusts a handle match over a bigger name match", () => {
    const rows = [row({ id: "big", slug: "big", x_handle: "@someoneelse", x_follower_count: 99_000_000 }), row({ id: "right", slug: "right", x_follower_count: 30_000 })];
    expect(choosePerson(rows, "Serena Williams", "@SerenaWilliams")?.slug).toBe("right");
  });

  it("takes an exact full name with a real following, the biggest when there are several", () => {
    const rows = [row({ slug: "small", x_handle: null, x_follower_count: MIN_FOLLOWERS_BY_NAME }), row({ slug: "big", x_handle: null, x_follower_count: 5_000_000 })];
    expect(choosePerson(rows, "serena williams", null)?.slug).toBe("big");
  });

  it("refuses a stray scraped row, a first-name match and a near miss", () => {
    expect(choosePerson([row({ x_handle: null, x_follower_count: 12 })], "Serena Williams", null)).toBeNull();
    expect(choosePerson([row({ x_handle: null, last_name: "" })], "Serena Williams", null)).toBeNull();
    expect(choosePerson([row({ x_handle: null, last_name: "Wiliams" })], "Serena Williams", null)).toBeNull();
  });

  it("matches through accents and punctuation", () => {
    expect(normalizeName("Beyoncé Knowles-Carter")).toBe("beyonce knowles carter");
    expect(choosePerson([row({ first_name: "Beyoncé", last_name: "Knowles-Carter", x_handle: null })], "Beyonce Knowles Carter", null)).not.toBeNull();
  });

  it("points a bare filename at production's avatars bucket, and drops a row with no face", () => {
    expect(prodAvatarUrl("a.jpg")).toBe("https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/avatars/a.jpg");
    expect(prodAvatarUrl("https://x.test/a.jpg")).toBe("https://x.test/a.jpg");
    expect(choosePerson([row({ image_url: null })], "Serena Williams", "@serenawilliams")).toBeNull();
  });
});

describe("extractJson", () => {
  it("reads the last json fence, else the outermost braces, else nothing", () => {
    expect(extractJson("draft ```json\n{\"a\":1}\n``` final ```json\n{\"a\":2}\n```")).toEqual({ a: 2 });
    expect(extractJson("Here you go: {\"people\": []} done")).toEqual({ people: [] });
    expect(extractJson("no json here")).toBeNull();
    expect(extractJson("{\"people\": [ cut off")).toBeNull();
  });
});

const research = (name: string, url: string, over: Partial<ResearchedPerson> = {}): ResearchedPerson => ({
  name,
  tagline: "Tennis great",
  lanes: ["sports"],
  categories: [],
  recent: true,
  happened: "Won a big match on 2026-09-01 in front of everyone.",
  sources: [{ publisher: "Paper", title: "She won", url, date: "2026-09-01" }],
  ...over,
});

describe("parseResearch", () => {
  it("keeps valid people and counts the rest", () => {
    const out = parseResearch({ people: [research("Serena Williams", "https://paper.test/a"), { name: "x" }] });
    expect(out.people).toHaveLength(1);
    expect(out.invalid).toBe(1);
    expect(parseResearch(null)).toEqual({ people: [], invalid: 0 });
  });
});

describe("assembleCards", () => {
  const show = (key: string, lanes: SpinShow["lanes"] = ["sports"]): SpinShow => ({ key, name: key, host: "Host", imageUrl: `https://img.test/${key}.jpg`, dlogosId: "pid", dlogosSlug: `${key}-slug`, lanes });
  const pool: PoolSnapshot = {
    speakers: [{ key: "old-hand", name: "Old Hand", tagline: "x", imageUrl: "https://img.test/o.jpg", dlogosSlug: "old-hand-slug", lanes: ["tech"] } as SpinSpeaker],
    shows: [show("new-heights"), show("first-take"), show("tech-show", ["tech"])],
    cards: [{ speakerKey: "old-hand", showKey: "tech-show" } as SpinCard],
  };
  const person = (slug: string, name: string) => ({ id: slug, slug, name, imageUrl: `https://img.test/${slug}.jpg`, xHandle: slug, followers: 100_000 });
  const found: Found[] = [
    { ref: "p1", research: research("Serena Williams", "https://paper.test/serena"), person: person("serena-slug", "Serena Williams") },
    { ref: "p2", research: research("Old Hand", "https://paper.test/old", { lanes: ["tech"] }), person: person("old-hand-slug", "Old Hand") },
  ];
  const written = (over: Record<string, unknown> = {}) => ({
    ref: "p1",
    showKey: "new-heights",
    verdict: "timely",
    headline: "Serena — back on top",
    line: "Serena Williams just won again, and the Kelces would love the story!",
    whyNow: "She won on 2026-09-01, her first title in years.",
    sources: [{ publisher: "Paper", title: "She won", url: "https://paper.test/serena/?utm=x" }],
    share: { hype: "Serena on New Heights would be huge!", ask: "Why is Serena not on New Heights yet?", direct: "New Heights, book Serena Williams." },
    ...over,
  });

  it("writes a sourced card in the house register, with the person as a real dLogos speaker", () => {
    const out = assembleCards(pool, found, [written()], "2026-09-20T00:00:00Z");
    expect(out.dropped).toEqual([]);
    expect(out.cards).toHaveLength(1);
    const c = out.cards[0];
    expect(c).toMatchObject({ speakerKey: "serena-slug", showKey: "new-heights", verdict: "timely", origin: "researched", existing: null, lane: "sports" });
    expect(c.headline).toBe("Serena, back on top");
    expect(c.line).not.toMatch(/[!—]/);
    expect(c.share?.hype).not.toMatch(/!/);
    // The source kept is the research's own record of it, not the writer's copy.
    expect(c.sources).toEqual([{ publisher: "Paper", title: "She won", url: "https://paper.test/serena", date: "2026-09-01" }]);
    expect(out.speakers).toEqual([expect.objectContaining({ key: "serena-slug", dlogosSlug: "serena-slug", lanes: ["sports"] })]);
  });

  it("drops a card that cites a page the research never found, names nobody, or picks a show off the list", () => {
    const out = assembleCards(
      pool,
      found,
      [written({ sources: [{ publisher: "Blog", title: "?", url: "https://made.up/page" }] }), written({ ref: "p9" }), written({ showKey: "joe-rogan" }), { junk: true }],
      "t"
    );
    expect(out.cards).toEqual([]);
    expect(out.dropped.map((d) => d.reason)).toEqual(["cites no page the research found", "names nobody the research found", "show not in the verified list", expect.stringMatching(/^invalid card/)]);
  });

  it("never pairs the same two twice, and reuses a speaker the pool already has", () => {
    const old = [{ publisher: "Paper", title: "Old", url: "https://paper.test/old" }];
    const out = assembleCards(pool, found, [written(), written({ headline: "Again" }), written({ ref: "p2", showKey: "tech-show", sources: old }), written({ ref: "p2", showKey: "first-take", sources: old })], "t");
    expect(out.cards.map((c) => `${c.speakerKey}|${c.showKey}`)).toEqual(["serena-slug|new-heights", "old-hand|first-take"]);
    expect(out.dropped.map((d) => d.reason)).toEqual(["pairing already in the pool", "pairing already in the pool"]);
    expect(out.speakers.map((s) => s.key)).toEqual(["serena-slug"]);
  });

  it("lets only a real nomination be a jackpot, on the show fans asked for, linking its real page", () => {
    const fixed = new Map<string, RealNomination>([["p1", { person: found[0].person, nomineeSlug: "serena-williams-abc", showKey: "first-take", votes: 42 }]]);
    const real = assembleCards(pool, found, [written({ verdict: "great_pick" })], "t", fixed).cards[0];
    expect(real).toMatchObject({ verdict: "jackpot", showKey: "first-take", origin: "real", existing: { votes: 42, href: "/podcasts/first-take-slug/guests/serena-williams-abc" } });
    const claimed = assembleCards(pool, found, [written({ verdict: "jackpot" })], "t").cards[0];
    expect(claimed).toMatchObject({ verdict: "great_pick", existing: null });
  });
});

describe("callResearch", () => {
  const reply = (body: unknown, ok = true, status = 200) => Promise.resolve({ ok, status, json: () => Promise.resolve(body) } as Response);

  it("follows a paused turn and keeps the text from every part of the answer", async () => {
    const fetchImpl = jest
      .fn()
      .mockReturnValueOnce(reply({ content: [{ type: "text", text: "```json\n{\"people\": [" }], stop_reason: "pause_turn", usage: { input_tokens: 10, output_tokens: 5, server_tool_use: { web_search_requests: 2 } } }))
      .mockReturnValueOnce(reply({ content: [{ type: "text", text: "]}\n```" }], stop_reason: "end_turn", usage: { input_tokens: 20, output_tokens: 7 } }));
    const out = await callResearch({ apiKey: "k", system: "s", user: "u", fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(extractJson(out.text)).toEqual({ people: [] });
    expect(out.usage).toEqual({ inputTokens: 30, outputTokens: 12, searches: 2 });
    expect(out.stopReason).toBe("end_turn");
  });

  const noWait = () => Promise.resolve();

  it("sends no tools for the writing stage, and never puts the key in an error", async () => {
    const fetchImpl = jest.fn().mockReturnValue(reply({ error: { type: "overloaded_error", message: "busy" } }, false, 529));
    const err = await callResearch({ apiKey: "sk-secret", system: "s", user: "u", maxSearches: 0, fetchImpl: fetchImpl as unknown as typeof fetch, sleep: noWait }).catch((e) => e);
    expect(err).toBeInstanceOf(ResearchCallError);
    expect(err.code).toBe("overloaded_error");
    expect(`${err.message} ${err.code}`).not.toContain("sk-secret");
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).tools).toBeUndefined();
  });

  it("retries a dropped connection and an overloaded API, then gives up with a safe error", async () => {
    const ok = reply({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn" });
    const flaky = jest.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockReturnValueOnce(reply({}, false, 529)).mockReturnValueOnce(ok);
    await expect(callResearch({ apiKey: "k", system: "s", user: "u", fetchImpl: flaky as unknown as typeof fetch, sleep: noWait })).resolves.toMatchObject({ text: "{}" });
    expect(flaky).toHaveBeenCalledTimes(3);

    const down = jest.fn().mockRejectedValue(new TypeError("fetch failed"));
    const err = await callResearch({ apiKey: "k", system: "s", user: "u", fetchImpl: down as unknown as typeof fetch, sleep: noWait }).catch((e) => e);
    expect(err).toMatchObject({ code: "network" });
    expect(down).toHaveBeenCalledTimes(3);

    // Out of credit gets its own code, so callers stop instead of trying every lane.
    const broke = jest.fn().mockReturnValue(reply({ error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }, false, 400));
    await expect(callResearch({ apiKey: "k", system: "s", user: "u", fetchImpl: broke as unknown as typeof fetch, sleep: noWait })).rejects.toMatchObject({ code: "out_of_credit" });

    // A plain 4xx is the request's fault: no retry.
    const bad = jest.fn().mockReturnValue(reply({ error: { type: "invalid_request_error" } }, false, 400));
    await callResearch({ apiKey: "k", system: "s", user: "u", fetchImpl: bad as unknown as typeof fetch, sleep: noWait }).catch(() => {});
    expect(bad).toHaveBeenCalledTimes(1);
  });
});

describe("the stored pool", () => {
  const speaker = { key: "s1", name: "S One", tagline: "t", imageUrl: "https://img.test/s1.jpg", dlogosSlug: "s1" } as SpinSpeaker;
  const card = (showKey: string) => ({ speakerKey: "s1", showKey, verdict: "timely", headline: "h", line: "A line.", sources: [], existing: null }) as SpinCard;

  it("reads anything unreadable as empty, and drops cards whose person is missing", () => {
    expect(parseStored("{not json")).toEqual(EMPTY_STORED);
    expect(parseStored(null)).toEqual(EMPTY_STORED);
    const parsed = parseStored(JSON.stringify({ version: 1, updatedAt: "t", speakers: [speaker], cards: [card("a"), { ...card("b"), speakerKey: "ghost" }] }));
    expect(parsed.cards.map((c) => c.showKey)).toEqual(["a"]);
  });

  it("merges a batch without duplicating people or pairings, and caps its size", () => {
    const once = mergeStored(EMPTY_STORED, { speakers: [speaker], cards: [card("a")] }, "t1");
    const twice = mergeStored(once, { speakers: [speaker], cards: [card("a"), card("b")] }, "t2");
    expect(twice.speakers).toHaveLength(1);
    expect(twice.cards.map((c) => c.showKey)).toEqual(["a", "b"]);
    expect(twice.updatedAt).toBe("t2");
    const many = Array.from({ length: STORED_CARD_LIMIT + 5 }, (_, i) => card(`show-${i}`));
    expect(mergeStored(EMPTY_STORED, { speakers: [speaker], cards: many }, "t").cards).toHaveLength(STORED_CARD_LIMIT);
  });

  /** A tiny app_configs table: one row, an optional forced miss on the next compare-and-swap. */
  function fakeClient(initial: { value: string; updated_at: string } | null, missOnce = false) {
    let row = initial;
    let miss = missOnce;
    const writes: string[] = [];
    const client = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
        insert: async (r: { value: string; updated_at: string }) => {
          if (row) return { error: { code: "23505" } };
          row = { value: r.value, updated_at: r.updated_at };
          writes.push(r.value);
          return { error: null };
        },
        update: (r: { value: string; updated_at: string }) => ({
          eq: () => ({
            eq: (_col: string, stamp: string) => ({
              select: async () => {
                if (miss || !row || row.updated_at !== stamp) {
                  // Someone else saved in between: their batch is now the row.
                  if (miss && row) row = { value: JSON.stringify(mergeStored(parseStored(row.value), { speakers: [speaker], cards: [card("theirs")] }, "x")), updated_at: "theirs" };
                  miss = false;
                  return { data: [], error: null };
                }
                row = { value: r.value, updated_at: r.updated_at };
                writes.push(r.value);
                return { data: [{ key: "k" }], error: null };
              },
            }),
          }),
        }),
      }),
    };
    return { client: client as never, rows: () => row, writes };
  }

  it("creates the row the first time", async () => {
    const db = fakeClient(null);
    await appendStored(db.client, { speakers: [speaker], cards: [card("a")] });
    expect(parseStored(db.rows()?.value).cards.map((c) => c.showKey)).toEqual(["a"]);
  });

  it("never overwrites a batch that saved in between: it reads again and merges on top", async () => {
    const db = fakeClient({ value: JSON.stringify(mergeStored(EMPTY_STORED, { speakers: [speaker], cards: [card("a")] }, "t0")), updated_at: "t0" }, true);
    const saved = await appendStored(db.client, { speakers: [speaker], cards: [card("mine")] });
    expect(saved.cards.map((c) => c.showKey).sort()).toEqual(["a", "mine", "theirs"]);
    expect(parseStored(db.rows()?.value).cards.map((c) => c.showKey).sort()).toEqual(["a", "mine", "theirs"]);
    expect(db.writes).toHaveLength(1);
  });
});

describe("faces", () => {
  const answer = (status: number, type: string, json?: unknown) => ({ ok: status < 300, status, headers: { get: () => type }, json: async () => json, arrayBuffer: async () => new ArrayBuffer(0) }) as unknown as Response;
  const summary = (over: Record<string, unknown>) => ({ type: "standard", title: "Bill Maher", thumbnail: { source: "https://thumb.wikimedia.org/x/330px-Bill.jpg?utm_source=api" }, ...over });

  it("keeps a face that loads, and never asks Wikipedia about it", async () => {
    const f = jest.fn().mockResolvedValue(answer(200, "image/jpeg"));
    await expect(liveFace("https://pbs.twimg.com/a.jpg", "Bill Maher", f as unknown as typeof fetch)).resolves.toBe("https://pbs.twimg.com/a.jpg");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("swaps a dead face for the article's lead photo, without the tracking query", async () => {
    const f = jest
      .fn()
      .mockResolvedValueOnce(answer(404, "image/jpeg"))
      .mockResolvedValueOnce(answer(200, "application/json", summary({})))
      .mockResolvedValueOnce(answer(200, "image/jpeg"));
    await expect(liveFace("https://pbs.twimg.com/dead.jpg", "Bill Maher", f as unknown as typeof fetch)).resolves.toBe("https://thumb.wikimedia.org/x/330px-Bill.jpg");
  });

  it("refuses a disambiguation page, a different title, or a photo from anywhere but Wikimedia", async () => {
    for (const body of [summary({ type: "disambiguation" }), summary({ title: "Bill Maher (disambiguation)" }), summary({ thumbnail: { source: "https://evil.test/x.jpg" } })]) {
      const f = jest.fn().mockResolvedValue(answer(200, "application/json", body));
      await expect(wikipediaFace("Bill Maher", f as unknown as typeof fetch)).resolves.toBeNull();
    }
  });

  it("looks an MP up without the letters after the name", async () => {
    const f = jest.fn().mockResolvedValue(answer(200, "application/json", summary({ title: "Nigel Farage" })));
    await expect(wikipediaFace("Nigel Farage MP", f as unknown as typeof fetch)).resolves.toMatch(/^https:\/\/thumb\.wikimedia\.org\//);
    expect(f.mock.calls[0][0]).toMatch(/summary\/Nigel_Farage$/);
  });
});

describe("minting a speaker page for someone not on dLogos", () => {
  const person = { id: "id", slug: "serena-williams-abc", name: "Serena Williams", imageUrl: "https://img.test/s.jpg", xHandle: "serenawilliams", followers: 100 };
  const answer = (data: Record<string, unknown>) => ({ success: true, data });

  it("is off unless it is switched on AND a key is set, and writes nothing while off", async () => {
    const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;
    expect(creationEnabled(env({}))).toBe(false);
    expect(creationEnabled(env({ SPIN_CREATE_SPEAKERS: "1" }))).toBe(false);
    expect(creationEnabled(env({ SPIN_CREATE_SPEAKERS: "1", PRODUCT_API_KEY: "k" }))).toBe(true);
    const fetchImpl = jest.fn();
    const out = await ensureSpeaker({ fetchJson: jest.fn(), fetchImpl: fetchImpl as unknown as typeof fetch, env: env({}) }, "Serena Williams");
    expect(out).toEqual({ status: "refused", reason: "creation is off" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("takes a page that was created or already there, under the researched name", () => {
    for (const status of ["created", "existing"]) {
      const out = readOutcome("Serena Williams", answer({ status, profile: { slug: person.slug, name: "Serena Williams" } }), person);
      expect(out).toEqual({ status, person });
    }
  });

  it("refuses a page for somebody else with that query, and one it cannot read back", () => {
    const wrong = readOutcome("Serena Williams", answer({ status: "created", profile: { slug: "x", name: "Venus Williams" } }), person);
    expect(wrong).toMatchObject({ status: "refused", reason: expect.stringContaining("Venus Williams") });
    expect(readOutcome("Serena Williams", answer({ status: "created", profile: { slug: "x", name: "Serena Williams" } }), null)).toMatchObject({ status: "refused" });
  });

  it("never guesses between profiles that already carry the name, and reports a refusal", () => {
    const review = readOutcome("Serena Williams", answer({ status: "needs_review", matches: [{ slug: "a" }, { slug: "b" }] }), null);
    expect(review).toEqual({ status: "needs_review", matches: ["a", "b"] });
    expect(readOutcome("Serena Williams", { success: false, error: "unauthorized" }, null)).toEqual({ status: "refused", reason: "unauthorized" });
    expect(readOutcome("Serena Williams", null, null)).toMatchObject({ status: "refused" });
  });
});
