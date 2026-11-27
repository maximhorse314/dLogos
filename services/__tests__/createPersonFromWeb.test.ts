/** @jest-environment node */
// The web-search pick's create path (verification, photo) with its outside calls mocked. The
// database half (dedupe by handle, Wikidata and name; the insert) also runs on PGlite (people.pglite.ts).
jest.mock("@/services/webPeopleSearch/enrich", () => ({ fetchWikipediaImages: jest.fn(), fetchWikipediaImagesByName: jest.fn() }));
jest.mock("@/services/webPeopleSearch/verifyX", () => ({ verifyWebPersonXHandle: jest.fn() }));
jest.mock("@/services/profilePhotoService", () => ({ storeProfilePhoto: jest.fn() }));
let fake: ReturnType<typeof fakeDb>;

import type { Db } from "@/db/client";
import { createPersonFromWeb } from "@/services/profiles/people";
import { fetchWikipediaImages, fetchWikipediaImagesByName } from "@/services/webPeopleSearch/enrich";
import { verifyWebPersonXHandle } from "@/services/webPeopleSearch/verifyX";
import { storeProfilePhoto } from "@/services/profilePhotoService";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";

type Row = Record<string, unknown>;

/** A Drizzle stand-in: each select answers the next queued rows ([] when none); inserts and updates echo their row. */
function fakeDb(selects: Row[][] = [], insertError?: unknown) {
  const inserted: Row[] = [];
  const updated: Row[] = [];
  const queue = [...selects];
  const select = () => {
    const chain: Record<string, unknown> = {};
    for (const m of ["from", "where", "innerJoin"]) chain[m] = () => chain;
    chain.limit = async () => queue.shift() ?? [];
    return chain;
  };
  const db = {
    select,
    insert: () => ({
      values: (v: Row) => {
        inserted.push(v);
        return {
          returning: async () =>
            insertError ? Promise.reject(insertError) : [{ id: "p-new", slug: "jane-doe-new", x_handle: v.xHandle, image_url: v.imageUrl }],
        };
      },
    }),
    update: () => ({
      set: (v: Row) => ({
        where: () => ({
          returning: async () => {
            updated.push(v);
            return [{ id: "p-new", slug: "jane-doe-new", image_url: v.imageUrl }];
          },
        }),
      }),
    }),
  } as unknown as Db;
  return { db, inserted, updated };
}

const person = (over: Partial<CachedWebPerson> = {}): CachedWebPerson =>
  ({ name: "Jane Doe", headline: "Founder of Acme", profiles: [], person_key: "jane-doe|acme", ...over }) as CachedWebPerson;
const PROVENANCE = { query: "founders", provider: "anthropic" };
const X = { platform: "x", url: "https://x.com/janedoe", handle: "janedoe" } as CachedWebPerson["profiles"][number];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.mocked(fetchWikipediaImages).mockResolvedValue({ thumbnail: null, original: null } as never);
  jest.mocked(fetchWikipediaImagesByName).mockResolvedValue({ thumbnail: null, original: null } as never);
  jest.mocked(verifyWebPersonXHandle).mockResolvedValue({ status: "verified", displayName: "Jane Doe", avatarUrl: null, followers: 0 });
  jest.mocked(storeProfilePhoto).mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

it("inserts a reserved kol profile stamped with provenance, social links and bio", async () => {
  fake = fakeDb();
  const profiles = [
    X,
    { platform: "wikipedia", url: "https://en.wikipedia.org/wiki/Jane_Doe" },
    { platform: "other", url: "https://example.com/misc" },
  ] as CachedWebPerson["profiles"];
  const result = await createPersonFromWeb(fake.db, { person: person({ profiles }), provenance: PROVENANCE, force: true });
  expect(result.created).toBe(true);
  const row = fake.inserted[0];
  expect(row).toMatchObject({ xHandle: "@janedoe", firstName: "Jane", lastName: "Doe", bio: "Founder of Acme", profileType: "reserved", nodeType: "kol" });
  expect(row.socialLinks).toEqual([
    { name: "X", url: "https://x.com/janedoe" },
    { name: "Wikipedia", url: "https://en.wikipedia.org/wiki/Jane_Doe" },
  ]);
  expect(row.webSearchMetadata).toMatchObject({
    query: "founders",
    person_key: "jane-doe|acme",
    provider: "anthropic",
    source_profiles: profiles,
    x_handle_verification: "verified",
  });
  expect(verifyWebPersonXHandle).toHaveBeenCalledWith("@janedoe", "Jane Doe");
});

it("keeps the follower count the X check read, so no second X lookup is needed (no profile.xHandleSet effect)", async () => {
  fake = fakeDb();
  jest.mocked(verifyWebPersonXHandle).mockResolvedValueOnce({ status: "verified", displayName: "Jane Doe", avatarUrl: null, followers: 42_000 });
  await createPersonFromWeb(fake.db, { person: person({ profiles: [X] }), provenance: PROVENANCE, force: true });
  expect(fake.inserted[0]).toMatchObject({ xHandle: "@janedoe", xFollowerCount: 42_000 });
  fake = fakeDb();
  jest.mocked(verifyWebPersonXHandle).mockResolvedValueOnce({ status: "unavailable" });
  await createPersonFromWeb(fake.db, { person: person({ profiles: [X] }), provenance: PROVENANCE, force: true });
  expect(fake.inserted[0].xFollowerCount).toBeUndefined();
});

it("drops a handle X does not know, or someone else's, from identity and links; keeps it when the lookup fails", async () => {
  const site = { platform: "website", url: "https://example.com" } as CachedWebPerson["profiles"][number];
  for (const status of ["not_found", "name_mismatch"] as const) {
    fake = fakeDb();
    jest.mocked(verifyWebPersonXHandle).mockResolvedValueOnce(status === "not_found" ? { status } : { status, displayName: "Other" });
    await createPersonFromWeb(fake.db, { person: person({ profiles: [X, site] }), provenance: PROVENANCE, force: true });
    expect(fake.inserted[0].xHandle).toBeNull();
    expect(fake.inserted[0].socialLinks).toEqual([{ name: "Website", url: "https://example.com" }]);
    expect((fake.inserted[0].webSearchMetadata as Row).x_handle_verification).toBe(status);
  }
  fake = fakeDb();
  jest.mocked(verifyWebPersonXHandle).mockResolvedValueOnce({ status: "unavailable" });
  await createPersonFromWeb(fake.db, { person: person({ profiles: [X] }), provenance: PROVENANCE, force: true });
  expect(fake.inserted[0].xHandle).toBe("@janedoe");
});

it("stores the photo: Wikipedia first, then the verified X avatar, then the model's URL", async () => {
  fake = fakeDb();
  jest.mocked(verifyWebPersonXHandle).mockResolvedValueOnce({ status: "verified", displayName: "Jane Doe", avatarUrl: "https://pbs.twimg.com/jane.jpg", followers: 0 });
  jest.mocked(fetchWikipediaImagesByName).mockResolvedValueOnce({ thumbnail: null, original: "https://upload.wikimedia.org/jane.jpg" } as never);
  jest.mocked(storeProfilePhoto).mockResolvedValueOnce("https://cdn.test/web/jane-doe-new.jpg");
  const result = await createPersonFromWeb(fake.db, {
    person: person({ profiles: [X], image_url: "https://model.test/jane.png" }),
    provenance: PROVENANCE,
    force: true,
  });
  expect(storeProfilePhoto).toHaveBeenCalledWith({
    urls: ["https://upload.wikimedia.org/jane.jpg", "https://pbs.twimg.com/jane.jpg", "https://model.test/jane.png"],
    pathStem: "web/jane-doe-new",
  });
  expect(fake.updated[0]).toEqual({ imageUrl: "https://cdn.test/web/jane-doe-new.jpg" });
  expect(result.profile?.image_url).toBe("https://cdn.test/web/jane-doe-new.jpg");
});

it("no storable photo: the profile as created, no update", async () => {
  fake = fakeDb();
  const result = await createPersonFromWeb(fake.db, { person: person(), provenance: PROVENANCE, force: true });
  expect(result.created).toBe(true);
  expect(fake.updated).toEqual([]);
});

it("a lost insert race answers the winner, not a duplicate", async () => {
  const winner = { id: "winner", slug: "jane", x_handle: "@janedoe" };
  fake = fakeDb([[], [], [], [], [], [winner]], Object.assign(new Error("dup"), { cause: { code: "23505" } }));
  const result = await createPersonFromWeb(fake.db, { person: person({ profiles: [X] }), provenance: PROVENANCE, force: true });
  expect(result).toEqual({ created: false, profile: winner });
});
