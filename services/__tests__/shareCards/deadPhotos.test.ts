import fs from "node:fs";
import path from "node:path";
import type { ResolvedPage } from "@/services/shareCards/types";
import type { CandidateData, NominationCardData } from "@/lib/share-templates/shared/types";

/**
 * A DEAD PHOTO, BY ITS SLOT'S ROLE (`PHOTO_SLOTS`), through the real generator and renderer:
 *  - a dead primary photo (the guest, the show) withholds the card: nothing is uploaded and
 *    the draw is logged;
 *  - a dead secondary avatar (a voter) is drawn as the initials placeholder the template uses
 *    for a fan with no photo, the card is stored, and the link is logged with the profile slug.
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";

const PAGE: ResolvedPage = {
  ref: { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } },
  podcast: { id: "p1", slug: "jre", name: "JRE", imageUrl: null },
  person: { id: "n1", slug: "michael-saylor", xHandle: null, firstName: "Michael", lastName: "Saylor", username: null, imageUrl: null },
  overrides: null,
  siteLabel: null,
  customTitle: null,
  ctaConfig: null,
  episode: null,
  poll: null,
};

jest.mock("@/services/shareCards/resolve", () => {
  const actual = jest.requireActual("@/services/shareCards/resolve");
  return { ...actual, resolvePage: async () => PAGE, resolveFan: async () => null };
});
const drawInputs = jest.fn(async (..._a: unknown[]): Promise<unknown> => null);
jest.mock("@/services/shareCards/draw/facts", () => ({ drawInputs: (...a: unknown[]) => drawInputs(...a) }));

import { drawWith, type DrawDeps } from "@/services/shareCards/draw/generate";
import { createImageLoader, loadImageResult, renderCardJpeg } from "@/services/shareCards/draw/render";

const FIXTURES = path.join(__dirname, "fixtures");
const HOST = "https://photos.test/";
const DEAD = `${HOST}dead.jpg`;

const CARD: NominationCardData = {
  guest: { name: "Michael Saylor", imageUrl: `${HOST}face.jpg` },
  podcast: { name: "JRE", imageUrl: `${HOST}show.png` },
  votes: 42,
  recentVoters: [
    { name: "Ana P.", imageUrl: DEAD, slug: "ana-p" },
    { name: "Ben T.", imageUrl: `${HOST}fan.webp`, slug: "ben-t" },
  ],
};
const poster = (card: NominationCardData): CandidateData => ({ kind: "nomination-rally-poster", data: card });

const realFetch = global.fetch;
beforeAll(() => {
  global.fetch = (async (input: string | URL) => {
    const url = String(input);
    const file = url.startsWith(HOST) ? path.join(FIXTURES, url.slice(HOST.length)) : null;
    if (!file || !fs.existsSync(file)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const bytes = fs.readFileSync(file);
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  }) as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

let now = Date.UTC(2026, 9, 14, 12, 0, 0);
function setup() {
  const upload = jest.fn(async (..._a: unknown[]) => ({ error: null }));
  const deps: DrawDeps = {
    db: {} as never,
    storage: { storage: { from: () => ({ upload }) } } as never,
    now: () => now,
    exists: async () => ({ state: "missing", modifiedAt: null }),
  };
  return { upload, deps };
}
const request = { ref: PAGE.ref, image: "nomination.rally-poster" as const };

let warn: jest.SpyInstance;
beforeEach(() => {
  jest.spyOn(console, "info").mockImplementation(() => {});
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  now += 10 * 60_000;
});
afterEach(() => jest.restoreAllMocks());

jest.setTimeout(60_000);

it("stores the card with a dead voter avatar drawn as initials, and logs the link with its slug", async () => {
  drawInputs.mockResolvedValueOnce({ item: poster(CARD), opts: {} });
  const { upload, deps } = setup();
  await drawWith(deps, [{ request }]);

  expect(upload).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls).toEqual([["share cards: dead avatar, drew initials", { slug: "ana-p", url: DEAD, reason: "HTTP 404" }]]);
  // The slot holds what the template draws for a voter with no photo at all.
  const placeholder = poster({ ...CARD, recentVoters: [{ ...CARD.recentVoters![0], imageUrl: null }, CARD.recentVoters![1]] });
  const expected = await renderCardJpeg(placeholder, {}, createImageLoader(loadImageResult, 0, 0));
  expect(Buffer.compare(upload.mock.calls[0][1] as Buffer, expected)).toBe(0);
});

it.each([
  ["guest photo", { ...CARD, guest: { ...CARD.guest, imageUrl: DEAD } }],
  ["podcast artwork", { ...CARD, podcast: { ...CARD.podcast, imageUrl: DEAD } }],
])("withholds the card when its %s is dead, and logs why", async (_label, card) => {
  drawInputs.mockResolvedValueOnce({ item: poster({ ...card, recentVoters: [CARD.recentVoters![1]] }), opts: {} });
  const { upload, deps } = setup();
  await drawWith(deps, [{ request }]);

  expect(upload).not.toHaveBeenCalled();
  expect(warn.mock.calls).toEqual([
    ["share cards: could not draw", { image: "nomination.rally-poster", error: `image did not load, card not stored: ${DEAD} (HTTP 404)` }],
  ]);
});
