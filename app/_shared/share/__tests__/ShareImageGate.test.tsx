import { ShareImageGate } from "../ShareImageGate";

/**
 * The App Router pages' share-image trigger: the page fires the server's request
 * for its `ssr` images and its SEO default, and renders nothing; no client code,
 * nothing awaited.
 */
const requestShareImagesInBackground = jest.fn((..._a: unknown[]) => undefined);
jest.mock("../draws", () => ({
  drawLater: (...a: unknown[]) => requestShareImagesInBackground(...a),
}));

beforeEach(() => requestShareImagesInBackground.mockClear());

const nomination = { page: "nomination" as const, ids: { podcast: "jre", person: "michael-saylor" } };
const podcast = { page: "podcast" as const, ids: { podcast: "jre" } };
const speaker = { page: "speaker" as const, ids: { person: "michael-saylor" } };

it("renders nothing and asks for each page's ssr images without waiting", () => {
  expect(ShareImageGate({ pages: [nomination, podcast] })).toBeNull();
  expect(requestShareImagesInBackground).toHaveBeenCalledWith([
    { ref: nomination, image: "nomination.default" },
    { ref: podcast, image: "podcast.default" },
  ]);
});

it("also asks for the page's SEO default, beside its default card", () => {
  ShareImageGate({ pages: [{ ...podcast, seoDefault: "pdd" }, { ...speaker, seoDefault: "SDD" }, { ...nomination, seoDefault: "gh" }] });
  expect(requestShareImagesInBackground).toHaveBeenCalledWith([
    { ref: podcast, image: "podcast.default" },
    { ref: podcast, image: "podcast.default", theme: "dark" },
    { ref: speaker, image: "speaker.default" },
    { ref: speaker, image: "speaker.default", theme: "dark" },
    { ref: nomination, image: "nomination.default" },
    { ref: nomination, image: "nomination.hype", theme: "light" },
  ]);
});

it("asks for the default card once when the SEO default is that card, and skips a custom slot or an unknown code", () => {
  ShareImageGate({ pages: [{ ...podcast, seoDefault: "pd" }, { ...nomination, seoDefault: "c3" }, { ...speaker, seoDefault: "zz" }, { ...podcast, seoDefault: null }] });
  expect(requestShareImagesInBackground).toHaveBeenCalledWith([
    { ref: podcast, image: "podcast.default" },
    { ref: nomination, image: "nomination.default" },
    { ref: speaker, image: "speaker.default" },
    { ref: podcast, image: "podcast.default" },
  ]);
});
