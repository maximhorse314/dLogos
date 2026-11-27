/** @jest-environment node */
// A post whose gate could not be read (a database blip) is never a 404 and never an error page: the head
// comes from the URL alone and stays indexable, the hero shows its failed state, the body renders nothing.
// While the URL's own page is saved, the failure fails the save instead (docs/playbooks/caching.md §1).
import { renderToStaticMarkup } from "react-dom/server";

const gateRead = jest.fn();
const relatedRead = jest.fn();
let saving = false;
jest.mock("@/app/(app)/blog/_lib/reads", () => ({
  blogPostGateCached: (slug: string) => gateRead(slug),
  relatedPostsCached: (slug: string) => relatedRead(slug),
}));
jest.mock("@/app/_shared/lib/renderKind", () => ({ inRuntimeSave: () => saving }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  unstable_rethrow: () => undefined,
}));

import { loadBlogPostGate, loadRelated } from "../loaders";
import { unavailableMetadata } from "../metadata";
import { BodyRegion, HeroRegion } from "../../_components/regions";

beforeEach(() => {
  jest.clearAllMocks();
  saving = false;
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const params = (slug: string) => Promise.resolve({ slug });

it("a failed read is `unavailable`, and fails a runtime save instead", async () => {
  gateRead.mockResolvedValue(null);
  expect(await loadBlogPostGate("held-null")).toEqual({ kind: "unavailable" });
  gateRead.mockRejectedValue(new Error("57014 statement timeout"));
  expect(await loadBlogPostGate("thrown")).toEqual({ kind: "unavailable" });
  saving = true;
  await expect(loadBlogPostGate("thrown-in-save")).rejects.toThrow("57014");
  relatedRead.mockRejectedValue(new Error("57014 statement timeout"));
  await expect(loadRelated("related-in-save")).rejects.toThrow("57014");
  saving = false;
  expect(await loadRelated("related-in-request")).toEqual([]);
});

it("the head from the URL alone: a title from the slug and the canonical path, indexable", () => {
  const head = unavailableMetadata("why-fans-should-shape-podcasts");
  expect(head.title).toBe("Why fans should shape podcasts | dLogos Blog");
  expect(head.alternates?.canonical).toBe("https://dlogos.xyz/blog/why-fans-should-shape-podcasts");
  expect(head.robots).toMatchObject({ index: true, follow: true });
});

it("the hero shows its failed state in the hero's box; the body renders nothing", async () => {
  gateRead.mockResolvedValue(null);
  const hero = renderToStaticMarkup(await HeroRegion({ params: params("a-blip") }));
  expect(hero).toContain("data-skeleton-target=\"blog-hero\"");
  expect(hero).toContain("This post couldn&#x27;t load.");
  expect(await BodyRegion({ params: params("a-blip") })).toBeNull();
});

it("a missing post is still a 404", async () => {
  gateRead.mockResolvedValue({ post: null });
  await expect(HeroRegion({ params: params("no-such-post") })).rejects.toThrow("NEXT_NOT_FOUND");
});
