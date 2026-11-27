// components/admin/hub/__tests__/live.test.ts
import {
  createLiveHubDataSource as createSource,
  HUB_CARD_NOT_READY,
  HUB_CARD_NOT_STORED,
  HUB_CARD_UNREADABLE,
  HUB_CARDS_UNREADABLE,
  HUB_ENTITY_UNIDENTIFIED,
  HUB_CARDS_REGENERATE_UNAVAILABLE,
} from "@/components/admin/hub/data/live";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import type { HubServerActions, LiveHubOptions } from "@/components/admin/hub/data/live";
import type { HubEntity, HubMilestoneView, HubShareActions } from "@/components/admin/hub/types";

// The real Server Actions are server code; every test hands the source fakes instead.
jest.mock("@/components/admin/hub/data/serverActions", () => ({ HUB_SERVER_ACTIONS: {} }));
const putSignedUpload = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock("@/app/_shared/lib/putSignedUpload", () => ({ putSignedUpload: (...a: unknown[]) => putSignedUpload(...a) }));

// The one polling schedule, stubbed: the composer's wait is asserted on its inputs.
const waitForShareImage = jest.fn(async (..._a: unknown[]) => true);
jest.mock("@/lib/share-templates/probe", () => ({ waitForShareImage: (...a: unknown[]) => waitForShareImage(...a) }));

const ticket = (url: string | null) => ({ url, token: null, requestedAt: "2026-10-14T10:00:00.000Z" });
/** The share Server Actions as AdminHubHost hands them in, each a jest mock. */
function shareActions(overrides: Partial<Record<keyof HubShareActions, jest.Mock>> = {}) {
  return {
    regenerate: jest.fn(async (..._a: unknown[]) => ({ success: true, data: ticket("https://cdn/redrawn.jpg") })),
    compose: jest.fn(async (..._a: unknown[]) => ({ success: true, data: { url: "https://cdn/composer/abc.jpg", requestedAt: "2026-10-14T10:00:00.000Z" } })),
    ...overrides,
  };
}

jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn(async () => "tok-123") }));

// The candidate loaders are the share-cards preview's own (tested by use over
// the public endpoints); here they are mocked so cards() COMPOSITION is what is
// under test — which picks are built, which families come back, where the
// route's customTitle lands.
const loadNominationCard = jest.fn(async (pick: { guestName: string; podcastName: string }) => ({
  guest: { name: pick.guestName, imageUrl: null as string | null },
  podcast: { name: pick.podcastName, imageUrl: null as string | null },
  votes: 333 as number | null,
  recentVoters: [] as never[],
}));
const loadNominationExtras = jest.fn(async () => ({
  quotes: [{ text: "Do it", name: "A Fan", imageUrl: null, role: "fan" as const }],
  question: { question: null, asker: null, wantCount: null },
  catalyst: { catalyst: null, descriptor: null },
}));
const loadPodcastCard = jest.fn(async (pick: { name: string }) => ({
  podcast: { name: pick.name, imageUrl: null },
  nominationsCount: null,
  votesTotal: null,
  topGuests: [],
}));
const loadSpeakerCard = jest.fn(async (pick: { name: string }) => ({
  speaker: { name: pick.name, imageUrl: null },
  showsCount: null,
  votesTotal: null,
  topShows: [],
}));
const loadSpeakerMomentum = jest.fn(async (pick: { name: string }, windowDays: number) => ({
  speaker: { name: pick.name, imageUrl: null },
  windowDays,
  votesInWindow: null,
  votesTotal: null,
  showsCount: null,
  topShowsInWindow: [],
}));
jest.mock("@/lib/share-templates/data/liveData", () => ({
  LIVE_MOMENTUM_WINDOW_DAYS: 90,
  loadNominationCard: (...a: unknown[]) => loadNominationCard(...(a as [never])),
  loadNominationExtras: (...a: unknown[]) => loadNominationExtras(),
  loadPodcastCard: (...a: unknown[]) => loadPodcastCard(...(a as [never])),
  loadSpeakerCard: (...a: unknown[]) => loadSpeakerCard(...(a as [never])),
  loadSpeakerMomentum: (...a: unknown[]) => loadSpeakerMomentum(...(a as [never, never])),
}));

const PODCAST_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const PROFILE_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";

const podcastRef = { id: PODCAST_ID, slug: "jre", name: "The Joe Rogan Experience", imageUrl: "https://cdn/jre.jpg" };
const speakerRef = { id: PROFILE_ID, slug: "michael-saylor", name: "Michael Saylor", xHandle: "@saylor", imageUrl: "https://cdn/saylor.jpg" };

const PODCAST: HubEntity = { kind: "podcast", key: PODCAST_ID, name: podcastRef.name, href: "https://dlogos.xyz/podcasts/jre", podcast: podcastRef };
const SPEAKER: HubEntity = { kind: "speaker", key: PROFILE_ID, name: speakerRef.name, href: "https://dlogos.xyz/profiles/michael-saylor", speaker: speakerRef };
const NOMINATION: HubEntity = {
  kind: "nomination",
  key: `${PODCAST_ID}:${PROFILE_ID}`,
  name: "Michael Saylor on The Joe Rogan Experience",
  href: "https://dlogos.xyz/podcasts/jre/guests/michael-saylor",
  podcast: podcastRef,
  speaker: speakerRef,
};

const fetchMock = jest.fn();
type Method = keyof HubServerActions;
/** Every Server Action the source calls, each a jest mock answering an envelope; set per test with `answer`. */
let actions: Record<Method, jest.Mock>;
const ok = (data: unknown, message?: string) => ({ success: true, data, ...(message ? { message } : {}) });
function answer(method: Method, envelope: unknown) {
  actions[method].mockResolvedValue(envelope);
}
/** The source under test, over the fake actions. */
const createLiveHubDataSource = (opts: LiveHubOptions = {}) => createSource({ actions: actions as unknown as HubServerActions, ...opts });
/** The arguments the action got on its `index`th call, after the access token. */
const argsOf = (method: Method, index = 0) => actions[method].mock.calls[index].slice(1);

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  const methods: Method[] = [
    "overview", "seeding", "cards", "saveCarousel", "saveShareOverrides", "milestones", "saveMilestoneOverride", "post",
    "markPosted", "retryPost", "notes", "addNote", "links", "checkAlias", "createAlias", "setAliasDisabled", "removeAlias",
    "managers", "addManager", "removeManager", "manageSave", "manageStatuses", "spinRound",
    "saveNominationPledgeOverride", "causes", "causeOrganizations", "saveCause", "removeCause",
    "catalysts", "inviteCatalyst", "setCatalystChampion", "removeCatalyst", "prepareImage", "confirmImage", "clearImage",
  ];
  actions = Object.fromEntries(methods.map((m) => [m, jest.fn(async () => { throw new Error(`unanswered action: ${m}`); })])) as Record<Method, jest.Mock>;
});

/** Uploads are the one HTTP call left: answers by the first matching path fragment. */
function route(map: Record<string, unknown>) {
  fetchMock.mockImplementation(async (url: string) => {
    const hit = Object.keys(map).find((k) => url.startsWith(k));
    if (!hit) throw new Error(`unrouted request: ${url}`);
    return { ok: true, status: 200, json: async () => ({ success: true, data: map[hit] }) } as unknown as Response;
  });
}

const OVERVIEW = { stats: [{ id: "votes", label: "Votes", value: 333 }], nextMilestone: null, lastPost: null };
const CARDS = { uploads: [{ slot: 1, imageUrl: "https://cdn/c1.jpg", carouselPosition: 1 }], overrides: { speakerImageUrl: "https://cdn/o.jpg" }, customTitle: null };

function urlOf(index = 0): string {
  return fetchMock.mock.calls[index][0] as string;
}
function initOf(index = 0): RequestInit {
  return fetchMock.mock.calls[index][1] as RequestInit;
}

describe("live hub data source", () => {
  it("addresses each kind with exactly the refs its schema allows", async () => {
    const src = createLiveHubDataSource();
    answer("overview", ok(OVERVIEW));
    answer("seeding", ok({ sections: [], lastSeededAt: null }));

    await src.overview(PODCAST);
    expect(argsOf("overview", 0)).toEqual([{ kind: "podcast", podcastId: PODCAST_ID }]);
    expect(actions.overview.mock.calls[0][0]).toBe("tok-123");

    // A speaker ref carrying a podcast id is rejected by HubEntityRefSchema as
    // firmly as a missing one, so it must not be sent.
    await src.overview(SPEAKER);
    expect(argsOf("overview", 1)).toEqual([{ kind: "speaker", profileId: PROFILE_ID }]);

    // ... and an entity that happens to know a ref its kind does not address
    // must not send it either: the schema rejects the extra one.
    await src.overview({ ...PODCAST, speaker: speakerRef });
    expect(argsOf("overview", 2)).toEqual([{ kind: "podcast", podcastId: PODCAST_ID }]);

    await src.seeding(NOMINATION);
    expect(argsOf("seeding")).toEqual([{ kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID }]);
  });

  it("builds the page's og images' addresses from its slugs, asking the server for nothing", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";
    const share = shareActions();
    const light = await createLiveHubDataSource({ share }).storedShareImages(NOMINATION, "light");
    expect(light.map((i) => [i.token, i.label, i.url])).toEqual(
      [
        ["gd", "Default"],
        ["gc", "Casual"],
        ["gt", "Thoughtful"],
        ["gr", "Rally"],
        ["gh", "Hype"],
      ].map(([token, label]) => [token, label, `https://sb.test/storage/v1/object/public/seo-images/share/nomination/jre/michael-saylor/${token}.jpg`]),
    );
    const dark = await createLiveHubDataSource({ share }).storedShareImages(PODCAST, "dark");
    expect(dark.map((i) => [i.image, i.token, i.url])).toEqual([["podcast.default", "pdd", "https://sb.test/storage/v1/object/public/seo-images/share/podcast/jre/pdd.jpg"]]);
    expect(share.regenerate).not.toHaveBeenCalled();
    expect(share.compose).not.toHaveBeenCalled();
  });

  it("redraws one stored image through the action it was handed, by the page's refs, and returns the URL to poll", async () => {
    const share = shareActions();
    const url = await createLiveHubDataSource({ share }).regenerateShareImage(NOMINATION, "nomination.casual", "dark");
    expect(share.regenerate).toHaveBeenCalledWith({ kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID }, "nomination.casual", "dark");
    expect(url).toBe("https://cdn/redrawn.jpg");
    const failing = shareActions({ regenerate: jest.fn(async () => ({ success: false, message: "This account can't manage this page." })) });
    await expect(createLiveHubDataSource({ share: failing }).regenerateShareImage(NOMINATION, "nomination.default", "light")).rejects.toThrow(
      "This account can't manage this page.",
    );
  });

  it("says where to regenerate when mounted without the share actions", async () => {
    const src = createLiveHubDataSource();
    await expect(src.regenerateShareImage(NOMINATION, "nomination.default", "light")).rejects.toThrow(HUB_CARDS_REGENERATE_UNAVAILABLE);
  });

  it("refuses an entity it cannot address, without calling the server", async () => {
    const src = createLiveHubDataSource();
    answer("overview", ok(OVERVIEW));
    const broken: HubEntity = { ...NOMINATION, speaker: undefined };
    await expect(src.overview(broken)).rejects.toThrow(HUB_ENTITY_UNIDENTIFIED);
    expect(actions.overview).not.toHaveBeenCalled();
  });

  it("composes the nomination gallery: the candidate families over the pair the loaders answered", async () => {
    const src = createLiveHubDataSource();
    answer("cards", ok({ ...CARDS, customTitle: "The Bitcoin conversation" }));

    const gallery = await src.cards(NOMINATION);
    // RESTATED for the v3 print set: five more nomination families, in register
    // order after the inventory ones. The MONEY families are absent because
    // `pledgingUi` defaults false — the gate, not an oversight (asserted below).
    // The registry's page entries in registry order (no fan cards: the hub has no
    // fan; no pitch: its words come from the spin pool).
    expect(gallery.families.map((f) => f.id)).toEqual([
      "default", "casual", "thoughtful", "rally", "hype",
      "invitation", "milestone", "rally-poster", "to-the-host", "first-movers", "next-rung",
      "voices", "question", "catalyst", "confirmed", "episode-live", "video", "journey", "voters",
    ]);
    // The pick is built from the entity, kind-scoped, images resolved.
    expect(loadNominationCard).toHaveBeenCalledWith(
      expect.objectContaining({
        podcastId: PODCAST_ID,
        podcastName: "The Joe Rogan Experience",
        guestName: "Michael Saylor",
        nomineeProfileId: PROFILE_ID,
      }),
    );
    // The route's customTitle reaches the DEFAULT tone's card and no other.
    const def = gallery.families.find((f) => f.id === "default")!;
    const casual = gallery.families.find((f) => f.id === "casual")!;
    expect((def.item.data as { customTitle?: string | null }).customTitle).toBe("The Bitcoin conversation");
    expect((casual.item.data as { customTitle?: string | null }).customTitle).toBeNull();
    // The loaders' facts land on their families; the outcome facts stay honest holes.
    const voices = gallery.families.find((f) => f.id === "voices")!;
    expect((voices.item.data as { quotes: unknown[] }).quotes).toHaveLength(1);
    const confirmed = gallery.families.find((f) => f.id === "confirmed")!;
    expect((confirmed.item.data as { confirmedOn: string | null }).confirmedOn).toBeNull();
    expect(gallery.uploads).toEqual(CARDS.uploads);
    expect(gallery.overrides).toEqual(CARDS.overrides);
  });

  it("offers the money families only when the pledging UI is on for the host", async () => {
    answer("cards", ok(CARDS));
    const off = await createLiveHubDataSource().cards(NOMINATION);
    expect(off.families.filter((f) => f.kind.startsWith("nomination-pledge"))).toEqual([]);

    answer("cards", ok(CARDS));
    const on = await createLiveHubDataSource({ pledgingUi: true }).cards(NOMINATION);
    expect(on.families.filter((f) => f.kind.startsWith("nomination-pledge")).map((f) => f.id)).toEqual([
      "pledge-pot", "pledge-milestone", "pledge-backers", "pledge-backer", "pledge-founding",
    ]);
    // The position is EMPTY: `get_nomination_pledge_totals` is service-role only,
    // so a browser loader cannot read it and does not pretend to. The counting
    // families withhold on that; the founding ask is the one that stands.
    const pot = on.families.find((f) => f.id === "pledge-pot")!;
    expect((pot.item.data as { totalAmountCents: number | null }).totalAmountCents).toBeNull();
  });

  it("draws the money families from the pledge position the cards action read", async () => {
    // The service reads the position server-side (its stats are service-role only).
    // Before it did, every money tile read "No pledge on this nomination yet" over
    // a nomination with real pledges, and the founding ask stood over them.
    const cause = { name: "Center For Humane Technology", logoUrl: null };
    answer(
      "cards",
      ok({
        ...CARDS,
        pledge: {
          pledge: { totalAmountCents: 500, backerCount: 1, backers: [{ name: "Ankit B.", imageUrl: null }], privateBackerCount: 0, beneficiary: cause },
          pledgeBacker: { amountLabel: "$5", backerName: "Ankit B." },
        },
      }),
    );
    const gallery = await createLiveHubDataSource({ pledgingUi: true }).cards(NOMINATION);
    const available = (id: string) => candidateAvailability(gallery.families.find((f) => f.id === id)!.item).available;
    // The fan's own pledge cards (cause, figure, pair) are fan entries, never gallery tiles.
    for (const id of ["pledge-pot", "pledge-milestone", "pledge-backers", "pledge-backer"]) {
      expect([id, available(id)]).toEqual([id, true]);
    }
    // A pledge stands, so the founding ask is retired.
    expect(available("pledge-founding")).toBe(false);
  });

  it("gives podcast and speaker pages their own families, from their own loaders", async () => {
    const src = createLiveHubDataSource();
    answer("cards", ok({ uploads: [], overrides: {}, customTitle: null }));

    // RESTATED: five print families joined each browse entity.
    const podcast = await src.cards(PODCAST);
    expect(podcast.families.map((f) => f.kind)).toEqual([
      "podcast-default", "podcast-leaderboard",
      "podcast-board", "podcast-wall", "podcast-duel", "podcast-crowd", "podcast-podium",
    ]);
    expect(loadPodcastCard).toHaveBeenCalledWith(expect.objectContaining({ id: PODCAST_ID, name: "The Joe Rogan Experience" }));

    const speaker = await src.cards(SPEAKER);
    expect(speaker.families.map((f) => f.kind)).toEqual([
      "speaker-default", "speaker-momentum",
      "speaker-tally", "speaker-tally-centred", "speaker-rooms", "speaker-duel", "speaker-crowd", "speaker-plinth",
    ]);
    expect(loadSpeakerMomentum).toHaveBeenCalledWith(expect.objectContaining({ id: PROFILE_ID, name: "Michael Saylor" }), 90);
  });

  /**
   * Deviation 3, pinned: an unanswered vote count no longer fails the gallery —
   * the register carries `votes: null` honestly. The default card ships with
   * the null (its draw prints no numeral) and the milestone family is WITHHELD
   * with the register's own reason, never rendered over a number nobody has.
   */
  it("carries votes:null through, and availability withholds the milestone family for it", async () => {
    const src = createLiveHubDataSource();
    answer("cards", ok(CARDS));
    loadNominationCard.mockResolvedValueOnce({
      guest: { name: "Michael Saylor", imageUrl: null },
      podcast: { name: "The Joe Rogan Experience", imageUrl: null },
      votes: null,
      recentVoters: [],
    });

    const gallery = await src.cards(NOMINATION);
    const def = gallery.families.find((f) => f.id === "default")!;
    expect((def.item.data as { votes: number | null }).votes).toBeNull();
    const milestone = gallery.families.find((f) => f.id === "milestone")!;
    const a = candidateAvailability(milestone.item);
    expect(a).toEqual({ available: false, reason: "Vote count unknown" });
  });

  it("refuses a cards response missing a key rather than substituting an empty one", async () => {
    // Shape drift, not an empty page. An empty `uploads` array reads as "no cards
    // uploaded", which is a claim; a missing key is the route having changed.
    // `customTitle` is presence-checked too (null is its ordinary value): an
    // older route without it would re-bake a custom-titled card title-less.
    for (const partial of [
      { overrides: {}, customTitle: null },
      { uploads: [], customTitle: null },
      { uploads: [], overrides: {} },
    ]) {
      const src = createLiveHubDataSource();
      answer("cards", ok(partial));
      await expect(src.cards(PODCAST)).rejects.toThrow(HUB_CARDS_UNREADABLE);
    }
  });

  it("uploads a custom image straight to storage: sign, PUT the bytes, confirm; clears through its action", async () => {
    const src = createLiveHubDataSource();
    const put = putSignedUpload;
    put.mockClear();
    answer("prepareImage", ok({ path: "hub/2026-10-16/u.x.jpg", signedUrl: "https://storage/signed", token: "t" }));
    answer("confirmImage", ok({ slot: 3, imageUrl: "https://cdn/new.jpg" }));
    answer("clearImage", ok({ deleted: true }));
    const file = new File(["x"], "c.jpg", { type: "image/jpeg" });

    await src.saveUpload(NOMINATION, 3, file);
    const ref = { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID };
    expect(argsOf("prepareImage")).toEqual([ref, 3, { size: file.size, type: "image/jpeg" }]);
    expect(put).toHaveBeenCalledWith("https://storage/signed", file, expect.any(Function));
    expect(argsOf("confirmImage")).toEqual([ref, 3, "hub/2026-10-16/u.x.jpg"]);
    expect(fetchMock).not.toHaveBeenCalled();

    await src.removeUpload(NOMINATION, 3);
    expect(argsOf("clearImage")).toEqual([ref, 3]);
  });

  it("a refused mint (storage not set up) reaches the toast as the action's sentence, and nothing is uploaded", async () => {
    const src = createLiveHubDataSource();
    const put = putSignedUpload;
    put.mockClear();
    answer("prepareImage", { success: false, data: null, error: "uploads_unavailable", message: "Custom images can't be uploaded until storage is set up." });
    await expect(src.saveUpload(NOMINATION, 3, new File(["x"], "c.jpg", { type: "image/jpeg" }))).rejects.toThrow("until storage is set up");
    expect(put).not.toHaveBeenCalled();
    expect(actions.confirmImage).not.toHaveBeenCalled();
  });

  it("sends the carousel order, empty list included", async () => {
    const src = createLiveHubDataSource();
    answer("saveCarousel", ok({ slots: [] }));
    await src.saveCarousel(NOMINATION, []);
    expect(argsOf("saveCarousel")).toEqual([{ kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID }, []]);
  });

  it("only writes share overrides when the admin asked for them to persist", async () => {
    const src = createLiveHubDataSource();
    answer("saveShareOverrides", ok({ share_overrides: null }));

    await src.saveShareOverrides(NOMINATION, { speakerImageUrl: "https://cdn/o.jpg" }, false);
    expect(actions.saveShareOverrides).not.toHaveBeenCalled();

    await src.saveShareOverrides(NOMINATION, { speakerImageUrl: "https://cdn/o.jpg" }, true);
    expect(argsOf("saveShareOverrides")).toEqual([
      { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID },
      { speakerImageUrl: "https://cdn/o.jpg" },
    ]);
  });

  it("reads and appends notes", async () => {
    const src = createLiveHubDataSource();
    const note = { id: "n1", body: "Producer replied.", authorEmail: "ankit@dlogos.xyz", createdAt: "2026-08-18T10:00:00.000Z" };
    answer("notes", ok([note]));
    expect(await src.notes(PODCAST)).toEqual([note]);

    answer("addNote", ok(note));
    const created = await src.addNote(PODCAST, "Producer replied.");
    expect(created).toEqual(note);
    expect(argsOf("addNote")).toEqual([{ kind: "podcast", podcastId: PODCAST_ID }, "Producer replied."]);
  });

  it("surfaces the service's own message when a read fails", async () => {
    const src = createLiveHubDataSource();
    answer("notes", { success: false, error: "read_failed", message: "Could not load the notes for this page." });
    await expect(src.notes(PODCAST)).rejects.toThrow("Could not load the notes for this page.");
  });

  it("reads the page's whole milestone picture from the server, and reports it as given", async () => {
    const src = createLiveHubDataSource();
    const view: HubMilestoneView = {
      config: { enabled: true, testMode: false },
      rules: [],
      history: [{ id: "p1", ruleKey: "nomination.votes", ruleLabel: "Votes", content: "333 fans", cardUrl: null, postedAt: "2026-08-18T10:00:00.000Z", status: "sent", tweetUrl: null, isTest: false, source: "auto", postedBy: null }],
    };
    answer("milestones", ok(view));

    const got = await src.milestones(NOMINATION);
    expect(argsOf("milestones")).toEqual([{ kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID }]);
    // The route is the authority on every figure here (which rules fired, what
    // each metric reads, whether a rule is muted). Anything this file layered on
    // top would be a second opinion nobody asked for.
    expect(got).toEqual(view);
  });

  /**
   * A PATCH. The mute switch and the text editor are two controls over one row,
   * and the route keeps whatever a request leaves out — so sending both fields
   * every time would make the switch reset a text edit that saved a second ago.
   */
  it("sends only the field the admin changed, and can clear the template with null", async () => {
    const src = createLiveHubDataSource();
    answer("saveMilestoneOverride", ok({ ruleKey: "nomination.votes" }));

    await src.saveMilestoneOverride(NOMINATION, "nomination.votes", { muted: true });
    expect(argsOf("saveMilestoneOverride", 0)).toEqual([
      { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID },
      "nomination.votes",
      { muted: true },
    ]);

    await src.saveMilestoneOverride(NOMINATION, "nomination.votes", { override: "New text {{link}}" });
    expect(argsOf("saveMilestoneOverride", 1)[2]).toEqual({ override: "New text {{link}}" });

    // `null` is the editor's "back to the default", and it must survive as null
    // rather than being dropped the way an absent key is.
    await src.saveMilestoneOverride(NOMINATION, "nomination.votes", { override: null });
    expect(argsOf("saveMilestoneOverride", 2)[2]).toEqual({ override: null });
  });

  /**
   * The route answers with a JOB id: posting is queued, so there is no row yet.
   * The seam promises a HubPost, so one is synthesised in the state the worker
   * writes first — and it must claim nothing more than that.
   */
  it("bridges the post's job id to a pending row, carrying the server's own message", async () => {
    const src = createLiveHubDataSource();
    answer("post", ok({ jobId: "job-9", deduped: false, test: true }, "Queued as a test. Nothing goes to X."));

    const res = await src.post(NOMINATION, { text: "333 fans", cardUrl: null, ruleKey: "nomination.votes", test: true });
    expect(res.message).toBe("Queued as a test. Nothing goes to X.");
    expect(res.post.status).toBe("posting");
    expect(res.post.content).toBe("333 fans");
    expect(res.post.isTest).toBe(true);
    expect(res.post.source).toBe("manual");
    expect(res.post.ruleLabel).toBe("Votes");
    // Nothing is on X, and this client is not the record of who posted.
    expect(res.post.tweetUrl).toBeNull();
    expect(res.post.postedBy).toBeNull();
    // Not a post id, and shaped so it cannot be read as one.
    expect(res.post.id).toBe("pending:job-9");
    expect(argsOf("post")).toEqual([
      { kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID },
      { ruleKey: "nomination.votes", text: "333 fans", cardUrl: null, test: true },
    ]);
  });

  it("falls back to its own sentence when the server wrote no message", async () => {
    const src = createLiveHubDataSource();
    answer("post", ok({ jobId: "job-1", deduped: false, test: false }));
    const res = await src.post(PODCAST, { text: "hello", cardUrl: null, ruleKey: null, test: false });
    expect(res.message).toBe("Queued.");
    expect(res.post.ruleLabel).toBeNull();
  });

  /**
   * The browser never uploads a card: a registry card attached in Share Cards is
   * drawn on the server for the post, and the post waits until it exists.
   */
  it("has the server draw an attached registry card, waits for it, and posts its URL", async () => {
    const share = shareActions();
    const src = createLiveHubDataSource({ share });
    answer("post", ok({ jobId: "job-2", deduped: false, test: false }));
    waitForShareImage.mockClear();

    const res = await src.post(NOMINATION, {
      text: "with a card",
      cardUrl: null,
      cardImage: { image: "nomination.milestone", theme: "light" },
      ruleKey: null,
      test: false,
    });

    expect(share.compose).toHaveBeenCalledWith({ kind: "nomination", podcastId: PODCAST_ID, profileId: PROFILE_ID }, "nomination.milestone", "light");
    expect(waitForShareImage).toHaveBeenCalledWith("https://cdn/composer/abc.jpg", { since: expect.any(Number) });
    expect(argsOf("post")[1].cardUrl).toBe("https://cdn/composer/abc.jpg");
    expect(res.post.cardUrl).toBe("https://cdn/composer/abc.jpg");
  });

  it("passes a card that is already public straight through", async () => {
    const share = shareActions();
    const src = createLiveHubDataSource({ share });
    answer("post", ok({ jobId: "job-3", deduped: false, test: false }));
    await src.post(NOMINATION, { text: "slot card", cardUrl: "https://cdn/slot-1.jpg", ruleKey: null, test: false });
    expect(share.compose).not.toHaveBeenCalled();
    expect(argsOf("post")[1].cardUrl).toBe("https://cdn/slot-1.jpg");
  });

  /**
   * Sending the post anyway would put out something the admin did not compose,
   * and the history row would look identical to a post nobody attached a card to.
   */
  it("does not post a bare browser preview that has no registry card behind it", async () => {
    const src = createLiveHubDataSource({ share: shareActions() });
    await expect(
      src.post(NOMINATION, { text: "with a card", cardUrl: "blob:http://localhost/gone", ruleKey: null, test: false }),
    ).rejects.toThrow(HUB_CARD_UNREADABLE);
    expect(actions.post).not.toHaveBeenCalled();
  });

  it("does not post when the server refuses the card, or the card never appears", async () => {
    const card = { image: "nomination.milestone" as const, theme: "light" as const };
    const refused = createLiveHubDataSource({ share: shareActions({ compose: jest.fn(async () => ({ success: false })) }) });
    await expect(refused.post(NOMINATION, { text: "x", cardUrl: null, cardImage: card, ruleKey: null, test: false })).rejects.toThrow(HUB_CARD_NOT_STORED);

    waitForShareImage.mockResolvedValueOnce(false);
    const slow = createLiveHubDataSource({ share: shareActions() });
    await expect(slow.post(NOMINATION, { text: "x", cardUrl: null, cardImage: card, ruleKey: null, test: false })).rejects.toThrow(HUB_CARD_NOT_READY);
    expect(actions.post).not.toHaveBeenCalled();
  });

  it("marks a post as posted and hands back the server's sentence", async () => {
    const src = createLiveHubDataSource();
    answer("markPosted", ok({ id: "p1", status: "sent" }, "Marked as posted."));

    const message = await src.markPosted(NOMINATION, "p1", "https://x.com/dlogosxyz/status/123");
    expect(argsOf("markPosted")).toEqual(["p1", "https://x.com/dlogosxyz/status/123"]);
    expect(message).toBe("Marked as posted.");
  });

  /**
   * The retry's refusals ARE the answer: "The poster will retry this one
   * itself" is an instruction, and a generic failure would throw it away.
   */
  it("retries a post, and surfaces the refusal when the poster still owns it", async () => {
    const src = createLiveHubDataSource();
    answer("retryPost", ok({ jobId: "job-4", deduped: false }, "Queued a new post. The failed one stays on the record."));
    expect(await src.retryPost(NOMINATION, "p2")).toBe("Queued a new post. The failed one stays on the record.");
    expect(argsOf("retryPost")).toEqual(["p2"]);

    answer("retryPost", { success: false, error: "event_live", message: "The poster will retry this one itself. Wait for it to settle." });
    await expect(src.retryPost(NOMINATION, "p2")).rejects.toThrow("The poster will retry this one itself. Wait for it to settle.");
  });

  describe("causes (the admin pledging actions over services/pledges/beneficiaryAdmin.ts)", () => {
    const OTHER_PROFILE = "9f2b6c1e-0000-4000-8000-000000000999";
    const cause = (id: string, nominee: string | null, position: number) => ({
      id,
      podcast_id: PODCAST_ID,
      nominee_profile_id: nominee,
      organization_id: `org-${id}`,
      organization_name_snapshot: `Org ${id}`,
      position,
      chosen_by: "dlogos",
      organization_eligible: true,
      freeze_active: false,
      committed_pledge_count: 0,
      pledging_closed: false,
    });

    it("reads the show's rows once and splits them into this nomination's and the show's defaults", async () => {
      const src = createLiveHubDataSource();
      answer("causes", ok({
        assignments: [cause("mine", PROFILE_ID, 1), cause("other", OTHER_PROFILE, 1), cause("show", null, 1)],
        freeze_override_active: false,
        environment: "testnet",
        freeze_active: null,
        pledge_enabled: false,
      }));

      const causes = await src.causes(NOMINATION);

      expect(argsOf("causes")).toEqual([PODCAST_ID]);
      expect(causes.causes.map((c) => c.id)).toEqual(["mine"]);
      expect(causes.showDefaults.map((c) => c.id)).toEqual(["show"]);
      expect(causes.pledgeEnabled).toBe(false);
    });

    it("reads an absent pledge switch as unknown, not off", async () => {
      const src = createLiveHubDataSource();
      answer("causes", ok({ assignments: [], freeze_active: null }));
      expect((await src.causes(NOMINATION)).pledgeEnabled).toBeNull();
    });

    it("reads a show's own causes (no nominee) and counts the nominations that set their own", async () => {
      const src = createLiveHubDataSource();
      answer("causes", ok({
        assignments: [
          cause("show", null, 1),
          cause("mine", PROFILE_ID, 1),
          cause("mine2", PROFILE_ID, 2),
          cause("other", OTHER_PROFILE, 1),
        ],
        pledge_enabled: true,
      }));

      const causes = await src.causes(PODCAST);

      expect(argsOf("causes")).toEqual([PODCAST_ID]);
      expect(causes.scope).toBe("show");
      expect(causes.causes.map((c) => c.id)).toEqual(["show"]);
      expect(causes.showDefaults).toEqual([]);
      expect(causes.nominationsWithOwnCauses).toBe(2);
    });

    it("marks a nomination's read as nomination scope", async () => {
      const src = createLiveHubDataSource();
      answer("causes", ok({ assignments: [], pledge_enabled: true }));
      expect((await src.causes(NOMINATION)).scope).toBe("nomination");
    });

    it("posts a show-wide cause with no nominee", async () => {
      const src = createLiveHubDataSource();
      answer("saveCause", ok({ assignment: { id: "a-1" }, created: true }));

      await src.saveCause(PODCAST, { position: 1, organizationId: "org-9", chosenBy: "show" });

      expect(argsOf("saveCause")[0]).toEqual({
        podcast_id: PODCAST_ID,
        nominee_profile_id: null,
        organization_id: "org-9",
        position: 1,
        chosen_by: "show",
      });
    });

    it("refuses a speaker without touching the network", async () => {
      const src = createLiveHubDataSource();
      await expect(src.causes(SPEAKER)).rejects.toThrow(HUB_ENTITY_UNIDENTIFIED);
      expect(actions.causes).not.toHaveBeenCalled();
    });

    it("posts a slot with the nomination's podcast id and nominee PROFILE id", async () => {
      const src = createLiveHubDataSource();
      answer("saveCause", ok({ assignment: { id: "a-1" }, created: true }));

      await src.saveCause(NOMINATION, { position: 2, organizationId: "org-9", chosenBy: "speaker" });

      expect(argsOf("saveCause")[0]).toEqual({
        podcast_id: PODCAST_ID,
        nominee_profile_id: PROFILE_ID,
        organization_id: "org-9",
        position: 2,
        chosen_by: "speaker",
      });
    });

    it("removes by assignment id", async () => {
      const src = createLiveHubDataSource();
      answer("removeCause", ok({ removed: "a-1" }, "Beneficiary removed."));

      expect(await src.removeCause(NOMINATION, "a-1")).toBe("Beneficiary removed.");
      expect(argsOf("removeCause")).toEqual([{ id: "a-1" }]);
    });

    // The refusal is the service's sentence, verbatim: it says why and what is still possible.
    it("rejects a frozen removal with the service's own message", async () => {
      const src = createLiveHubDataSource();
      answer("removeCause", {
        success: false,
        error: "beneficiary_frozen",
        message: "Pledges already name this beneficiary, so it cannot be removed. You can still add others.",
      });

      await expect(src.removeCause(NOMINATION, "a-1")).rejects.toThrow(
        "Pledges already name this beneficiary, so it cannot be removed. You can still add others.",
      );
    });

    it("reads the admin organization directory", async () => {
      const src = createLiveHubDataSource();
      answer("causeOrganizations", ok([{ id: "org-1", name: "Books for All" }]));
      expect(await src.causeOrganizations()).toEqual([{ id: "org-1", name: "Books for All" }]);
    });
  });

  it("carries the tools registry and announces what a tool would open", async () => {
    const announce = jest.fn();
    const src = createLiveHubDataSource({ announce });
    const tools = src.tools(SPEAKER);
    expect(tools.tools.length).toBeGreaterThan(0);
    tools.open("replace-photo");
    expect(announce).toHaveBeenCalledWith(expect.stringContaining("Replace photo"));
  });

  it("wears no chip by default, and whatever label the caller gives it", () => {
    expect(createLiveHubDataSource().sourceLabel).toBeNull();
    expect(createLiveHubDataSource({ sourceLabel: "Live (staging)" }).sourceLabel).toBe("Live (staging)");
  });
});

describe("live savePledgeEnabled", () => {
  it("turns a show's pledging on through the Page Layout save, scoped to that podcast", async () => {
    answer("manageSave", ok({ jobId: "job-1" }));
    answer("manageStatuses", ok({ "job-1": { status: "succeeded" } }));
    await createLiveHubDataSource().savePledgeEnabled(PODCAST, true);
    expect(argsOf("manageSave")).toEqual([{
      action: "save",
      section_id: "page_layout",
      queue: { inserts: [], updates: [{ id: PODCAST_ID, pledge_enabled: true }], deletes: [] },
      context: { podcast_id: PODCAST_ID },
    }]);
    expect(argsOf("manageStatuses")).toEqual([["job-1"]]);
  });

  it("refuses a nomination or speaker, which has no show-wide switch", async () => {
    await expect(createLiveHubDataSource().savePledgeEnabled(NOMINATION, true)).rejects.toThrow(HUB_ENTITY_UNIDENTIFIED);
    await expect(createLiveHubDataSource().savePledgeEnabled(SPEAKER, false)).rejects.toThrow(HUB_ENTITY_UNIDENTIFIED);
    expect(actions.manageSave).not.toHaveBeenCalled();
  });
});

describe("live saveNominationPledgeOverride", () => {
  it("writes the nomination's own override, keyed by its podcast and nominee profile ids", async () => {
    answer("saveNominationPledgeOverride", ok({ pledge_enabled: false }, "Pledging is off for this nomination."));
    await createLiveHubDataSource().saveNominationPledgeOverride(NOMINATION, false);
    expect(argsOf("saveNominationPledgeOverride")[0]).toEqual({
      podcast_id: PODCAST_ID,
      nominee_profile_id: PROFILE_ID,
      pledge_enabled: false,
    });
  });

  it("sends null to go back to the show's switch", async () => {
    answer("saveNominationPledgeOverride", ok({ pledge_enabled: null }));
    await createLiveHubDataSource().saveNominationPledgeOverride(NOMINATION, null);
    expect((argsOf("saveNominationPledgeOverride")[0] as { pledge_enabled: unknown }).pledge_enabled).toBeNull();
  });

  it("refuses a podcast or speaker, which has no nomination to override", async () => {
    await expect(createLiveHubDataSource().saveNominationPledgeOverride(PODCAST, true)).rejects.toThrow(HUB_ENTITY_UNIDENTIFIED);
    await expect(createLiveHubDataSource().saveNominationPledgeOverride(SPEAKER, null)).rejects.toThrow(HUB_ENTITY_UNIDENTIFIED);
    expect(actions.saveNominationPledgeOverride).not.toHaveBeenCalled();
  });
});
