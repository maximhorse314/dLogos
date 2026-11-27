import { hubShareImageRef, hubShareRef, regenerateStoredCards, storedImageChoices } from "../storedCards";

const ENTITY = {
  kind: "nomination" as const,
  key: "pid:gid",
  name: "G on P",
  href: "",
  podcast: { id: "pid", slug: "p", name: "P", imageUrl: null },
  speaker: { id: "gid", slug: "g", name: "G", xHandle: null, imageUrl: null },
};

const source = () => ({ regenerateShareImage: jest.fn(async (..._a: unknown[]) => "https://cdn/x.jpg") });

it("offers the registry's og entries for the page, one theme at a time", () => {
  expect(storedImageChoices(ENTITY, "light").map((c) => [c.image, c.token, c.label])).toEqual([
    ["nomination.default", "gd", "Default"],
    ["nomination.casual", "gc", "Casual"],
    ["nomination.thoughtful", "gt", "Thoughtful"],
    ["nomination.rally", "gr", "Rally"],
    ["nomination.hype", "gh", "Hype"],
  ]);
  expect(storedImageChoices(ENTITY, "dark").map((c) => c.token)).toEqual(["gdd", "gcd", "gtd", "grd", "ghd"]);
  expect(storedImageChoices({ ...ENTITY, kind: "speaker" }, "light").map((c) => c.token)).toEqual(["sd"]);
});

it("asks the server to redraw all five light nomination tones, one at a time", async () => {
  const s = source();
  const res = await regenerateStoredCards(s, ENTITY);
  expect(s.regenerateShareImage.mock.calls.map((c) => [c[1], c[2]])).toEqual([
    ["nomination.default", "light"],
    ["nomination.casual", "light"],
    ["nomination.thoughtful", "light"],
    ["nomination.rally", "light"],
    ["nomination.hype", "light"],
  ]);
  expect(s.regenerateShareImage.mock.calls[0][0]).toBe(ENTITY);
  expect(res).toEqual({ ok: 5, failed: 0 });
});

it("counts a refused request instead of stopping", async () => {
  const s = source();
  s.regenerateShareImage.mockRejectedValueOnce(new Error("rate_limited"));
  await expect(regenerateStoredCards(s, ENTITY)).resolves.toEqual({ ok: 4, failed: 1 });
});

it("redraws a podcast's one card", async () => {
  const s = source();
  const podcast = { kind: "podcast" as const, key: "pid", name: "P", href: "", podcast: ENTITY.podcast };
  await expect(regenerateStoredCards(s, podcast)).resolves.toEqual({ ok: 1, failed: 0 });
  expect(s.regenerateShareImage.mock.calls.map((c) => c[1])).toEqual(["podcast.default"]);
});

it("maps the hub entity to its registry page by slugs, and its share-link ref by id", () => {
  expect(hubShareImageRef(ENTITY)).toEqual({ page: "nomination", ids: { podcast: "p", person: "g" } });
  expect(hubShareImageRef({ ...ENTITY, kind: "podcast" })).toEqual({ page: "podcast", ids: { podcast: "p" } });
  expect(hubShareImageRef({ ...ENTITY, kind: "speaker" })).toEqual({ page: "speaker", ids: { person: "g" } });
  expect(hubShareImageRef({ ...ENTITY, speaker: undefined })).toBeNull();
  expect(hubShareRef(ENTITY)).toEqual({ kind: "nomination", podcast: "pid", profile: "gid" });
  expect(hubShareRef({ ...ENTITY, kind: "podcast" })).toEqual({ kind: "podcast", podcast: "pid" });
  expect(hubShareRef({ ...ENTITY, kind: "speaker" })).toEqual({ kind: "speaker", profile: "gid" });
});
