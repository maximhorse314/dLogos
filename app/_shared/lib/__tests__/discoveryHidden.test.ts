/** @jest-environment node */
// The reads with no Drizzle path yet that leave hidden nominations out with hiddenNominations.ts
// (the landing's activity band's pledges: `services/pledges` does not filter them). The Drizzle reads leave them
// out in SQL: services/__tests__/pglite/hiddenNominations.pglite.ts.
import { hiddenHref, isHidden, type HiddenNomination } from "../hiddenNominations";
import { loadSignalActivity } from "@/app/(app)/(home)/_lib/loaders";
import { listPublicPledgeActivity } from "@/services/pledges";
import { listSiteActivity } from "@/services/discovery";

jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("next/server", () => ({ ...jest.requireActual("next/server"), connection: async () => undefined }));
jest.mock("@/services/pledges", () => ({ listPublicPledgeActivity: jest.fn() }));
jest.mock("@/services/discovery", () => ({ ...jest.requireActual("@/services/discovery"), listSiteActivity: jest.fn() }));
jest.mock("@/services/nominations", () => ({
  listHiddenPairs: async () => [
    { podcastId: "s1", podcastSlug: "ghost-show", nomineeProfileId: "id-ghost-guest", nomineeSlug: "ghost-guest" },
    { podcastId: "s2", podcastSlug: "big-show", nomineeProfileId: "id-top", nomineeSlug: "top" },
  ],
}));
jest.mock("@/lib/services/callService", () => ({ callService: async (svc: (db: unknown, i: unknown) => unknown, input: unknown) => ({ data: await svc("db", input) }) }));

describe("isHidden", () => {
  const hidden: HiddenNomination[] = [{ podcastId: "s1", podcastSlug: "ghost-show", nomineeProfileId: "n1", nomineeSlug: "ghost-guest" }];
  it("matches the show by id or slug and the guest by profile id or slug, never by handle", () => {
    expect(isHidden(hidden, { id: "s1" }, "n1")).toBe(true);
    expect(isHidden(hidden, { slug: "ghost-show" }, "Ghost-Guest")).toBe(true);
    expect(isHidden(hidden, { id: "s1" }, "@GhostGuest")).toBe(false);
    expect(isHidden(hidden, { id: "s2", slug: "other" }, "n1")).toBe(false);
    expect(isHidden(hidden, { id: "s1" }, "someone-else")).toBe(false);
    expect(isHidden(hidden, { id: "s1" }, null)).toBe(false);
  });
});

const HIDDEN: HiddenNomination[] = [
  { podcastId: "s1", podcastSlug: "ghost-show", nomineeProfileId: "id-ghost-guest", nomineeSlug: "ghost-guest" },
  { podcastId: "s2", podcastSlug: "big-show", nomineeProfileId: "id-top", nomineeSlug: "top" },
];

const feedRow = (id: string) => ({
  id,
  rawId: id,
  kind: "vote",
  createdAt: "2026-10-01T00:00:00.000Z",
  actor: { id: "a", name: id, username: null, xHandle: null, slug: null, imageUrl: null },
  podcast: { id: "s2", slug: "big-show", name: "Big Show", imageUrl: null },
  nominee: { id: "id-decoy", slug: "decoy", xHandle: "decoy", name: "Decoy", imageUrl: null },
  topic: null,
  detail: null,
  platform: null,
  mediaType: null,
});

describe("the landing's activity band leaves hidden nominations out", () => {
  it("the service's rows stand, a pledge on a hidden pair goes", async () => {
    (listSiteActivity as jest.Mock).mockResolvedValue({ rows: [feedRow("decoy-vote")], nextCursor: null });
    const pledge = (id: string, nominee_slug: string) => ({ pledge_id: id, podcast_slug: "big-show", nominee_slug, created_at: "2026-10-02T00:00:00Z", total_amount_cents: 500 });
    (listPublicPledgeActivity as jest.Mock).mockResolvedValue([pledge("p-top", "top"), pledge("p-decoy", "decoy")]);
    const { rows } = await loadSignalActivity();
    expect(rows.map((r) => r.id).sort()).toEqual(["decoy-vote", "pledge-p-decoy"]);
  });
});

describe("hiddenHref", () => {
  it("reads the show and the guest off a nomination link", () => {
    expect(hiddenHref(HIDDEN, "/podcasts/big-show/guests/top?ref=x")).toBe(true);
    expect(hiddenHref(HIDDEN, "/podcasts/big-show/guests/@Top")).toBe(false);
    expect(hiddenHref(HIDDEN, "/podcasts/big-show/guests/decoy")).toBe(false);
    expect(hiddenHref(HIDDEN, "/podcasts/big-show")).toBe(false);
    expect(hiddenHref(HIDDEN, "/explore")).toBe(false);
  });
});
