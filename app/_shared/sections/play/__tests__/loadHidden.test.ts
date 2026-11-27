/** @jest-environment node */
// Spin and Swipe never land on a hidden nomination (`page_config.hidden`: its page is a 404). Spin's pool
// and a page's deck (its Spin top-up) cannot leave one out, so load.ts does, with the shared helper; the
// site's deck is rankings that leave it out in SQL, so it reads no hidden pairs.
import { loadSpinPool, loadSpinScope, loadSwipeDeckFor } from "../load";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";

jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
const mockLoadHidden = jest.fn(async () => [{ podcastId: "bankless-id", podcastSlug: "bankless", nomineeProfileId: "vitalik-id", nomineeSlug: "vitalik", xHandle: "vitalikbuterin" }]);
jest.mock("@/app/_shared/lib/hiddenNominations", () => ({
  ...jest.requireActual("@/app/_shared/lib/hiddenNominations"),
  loadHiddenNominations: () => mockLoadHidden(),
}));

const speaker = (key: string, slug: string): SpinSpeaker => ({ key, name: key, tagline: "", imageUrl: "", dlogosSlug: slug, xHandle: null, lanes: [], categories: [] });
const show = (key: string, id: string, slug: string): SpinShow => ({ key, name: key, host: "", imageUrl: "", dlogosId: id, dlogosSlug: slug, lanes: [], categories: [] });
const card = (speakerKey: string, showKey: string): SpinCard => ({ speakerKey, showKey, verdict: "jackpot", headline: "", line: "", sources: [], existing: null });
const SPEAKERS = [speaker("vitalik", "vitalik"), speaker("carmack", "carmack")];
const SHOWS = [show("bankless", "bankless-id", "bankless"), show("jre", "jre-id", "jre")];
const CARDS = [card("vitalik", "bankless"), card("carmack", "bankless"), card("vitalik", "jre")];
const pairs = (cards: SpinCard[]) => cards.map((c) => `${c.speakerKey}@${c.showKey}`);

jest.mock("@/lib/spin/data", () => ({ spinSpeakers: [], spinShows: [], spinCards: [], toSpeaker: (x: unknown) => x, toCards: (x: unknown) => x }));
jest.mock("@/services/spin", () => ({
  loadPoolForDatabase: async () => ({ speakers: SPEAKERS, shows: SHOWS, cards: CARDS, testPool: false }),
  readSpinPool: async () => ({ speakers: [], cards: [card("carmack", "jre"), card("vitalik", "bankless")] }),
  loadSpinScope: async () => ({ lock: "show", pinnedKey: "bankless", speakers: SPEAKERS, shows: [SHOWS[0]], cards: CARDS.slice(0, 2), candidates: [], asOf: "" }),
  loadSwipeDeck: async () => ({
    rooms: [
      { id: "bankless-id:vitalik", podcastId: "bankless-id", nomineeSlug: "vitalik", nomineeProfileId: "vitalik-id" },
      { id: "bankless-id:carmack", podcastId: "bankless-id", nomineeSlug: "carmack", nomineeProfileId: null },
      { id: "jre-id:vitalik", podcastId: "jre-id", nomineeSlug: "vitalik", nomineeProfileId: "vitalik-id" },
    ],
    asOf: "",
  }),
}));

describe("Spin and Swipe leave hidden nominations out", () => {
  it("/spin: no card, committed or generated, on a hidden pair", async () => {
    const pool = await loadSpinPool();
    expect(pairs(pool.cards)).toEqual(["carmack@bankless", "vitalik@jre"]);
    expect(pairs(pool.generated.cards)).toEqual(["carmack@jre"]);
  });

  it("a page's Spin: the hidden pair's card goes", async () => {
    const scope = await loadSpinScope("podcast", "bankless-id");
    expect(pairs(scope!.cards)).toEqual(["carmack@bankless"]);
  });

  it("a page's Swipe deck: the hidden pair's room goes", async () => {
    mockLoadHidden.mockClear();
    const deck = await loadSwipeDeckFor("bankless-id", null);
    expect(deck!.rooms.map((r) => r.id)).toEqual(["bankless-id:carmack", "jre-id:vitalik"]);
    expect(mockLoadHidden).toHaveBeenCalledTimes(1);
  });

  it("the site's Swipe deck reads no hidden pairs: its rankings leave them out in SQL", async () => {
    mockLoadHidden.mockClear();
    const deck = await loadSwipeDeckFor(null, null);
    expect(deck!.rooms.map((r) => r.id)).toEqual(["bankless-id:vitalik", "bankless-id:carmack", "jre-id:vitalik"]);
    expect(mockLoadHidden).not.toHaveBeenCalled();
  });
});
