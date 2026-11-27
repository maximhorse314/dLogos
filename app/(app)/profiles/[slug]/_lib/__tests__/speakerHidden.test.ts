/** @jest-environment node */
// The speaker view with a hidden nomination (`page_config.hidden`): the board statement
// (`services/profiles` `getSpeakerBoard`) leaves a hidden pair out of its rows and totals in SQL
// (services/__tests__/pglite/profileBundles.pglite.ts, nominationLists.pglite.ts); the pledge line is
// the person's money on every show except a hidden one's (the money statement, `getSpeakerMoney`).
import { getSpeakerBoard, getSpeakerMoney } from "@/services/profiles/page";

jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("@/lib/services/callService", () => ({ callService: async (svc: (db: unknown, i: unknown) => unknown, input: unknown) => ({ data: await svc("db", input) }) }));
const pledge = (podcastId: string, cents: number) => ({ podcast_id: podcastId, nominee_profile_id: "vitalik", nominee_slug: "vitalik-buterin", total_amount_cents: cents, backer_count: 1 });
jest.mock("@/services/profiles/page", () => ({
  getSpeakerBoard: jest.fn(async () => ({
    profileId: "vitalik",
    list: { rows: [], total: 0 },
    stats: { activeNominations: 1, totalSignatures: 3, fanCount: 2 },
    og: null,
    offers: {},
  })),
  getSpeakerMoney: jest.fn(async () => ({
    profileId: "vitalik",
    pledges: [pledge("bankless-id", 500), pledge("lex-id", 700)],
    boosts: [],
    hidden: [{ podcastId: "bankless-id", podcastSlug: "bankless", nomineeProfileId: "vitalik", nomineeSlug: "vitalik-buterin" }],
  })),
}));
jest.mock("@/services/spin", () => ({ readPlay: jest.fn() }));

import { loadSpeakerBoard, loadSpeakerPledgeSummary, loadSpeakerRankedBoard } from "../loaders/page";

it("the board reads the speaker by slug, its money in its own statement; the pledge line leaves the hidden show out", async () => {
  const { board, stats } = await loadSpeakerBoard("vitalik-buterin", 12);
  expect(jest.mocked(getSpeakerBoard).mock.calls[0][1]).toEqual({ slug: "vitalik-buterin", limit: 12, signatures: 5 });
  expect(jest.mocked(getSpeakerMoney).mock.calls[0][1]).toEqual({ slug: "vitalik-buterin" });
  expect(board.pledge_summary).toEqual({ total_amount_cents: 700, nomination_count: 1 });
  expect(stats).toEqual({ active_nominations: 1, total_signatures: 3, fan_count: 2 });
  expect(await loadSpeakerPledgeSummary("vitalik-buterin")).toEqual({ total_amount_cents: 700, nomination_count: 1 });
});

it("the podium's ranking waits for the board statement alone: no money on it", async () => {
  jest.mocked(getSpeakerMoney).mockClear();
  const { board } = await loadSpeakerRankedBoard("lex", 12);
  expect(board.pledge_summary).toBeNull();
  expect(getSpeakerMoney).not.toHaveBeenCalled();
});
