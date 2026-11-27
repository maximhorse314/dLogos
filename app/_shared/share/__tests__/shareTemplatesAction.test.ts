/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const list = jest.fn();
jest.mock("@/services/shareCards", () => ({ listNominationShareTemplates: (...a: unknown[]) => list(...a) }));
const cta = jest.fn();
jest.mock("@/services/appConfig", () => ({ getShareCardCta: (...a: unknown[]) => cta(...a) }));

import { loadNominationShareSlides, loadShareCardCta } from "../shareTemplatesAction";

const PODCAST = "10000000-0000-4000-8000-000000000001";
let ip = 0;

beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `50.0.0.${++ip}` });
});

it("rejects input that is not a podcast id and a profile id or slug (never an @handle)", async () => {
  for (const bad of [{ podcastId: "nope", nominee: "ada" }, { podcastId: PODCAST, nominee: "@ada" }, { podcastId: PODCAST, nominee: "ada lovelace" }]) {
    expect(await loadNominationShareSlides(bad)).toMatchObject({ success: false, error: "invalid_input", message: "That nomination could not be identified." });
  }
  expect(list).not.toHaveBeenCalled();
});

it("returns the nomination's slides from the service", async () => {
  const slides = [{ slot: 1, image_url: "https://x/1.jpg", width: null, height: null, hero_order: null }];
  list.mockResolvedValueOnce(slides);
  expect(await loadNominationShareSlides({ podcastId: PODCAST, nominee: "ada-lovelace" })).toEqual({ success: true, data: slides, message: undefined, error: null });
  expect(list).toHaveBeenCalledWith("db", { podcastId: PODCAST, nominee: "ada-lovelace" });
});

it("a failed read is a message, never internals", async () => {
  list.mockRejectedValueOnce(new Error("57014 timeout"));
  jest.spyOn(console, "error").mockImplementation(() => {});
  expect(await loadNominationShareSlides({ podcastId: PODCAST, nominee: "ada" })).toEqual({ success: false, data: null, error: "internal", message: "Those cards could not be loaded. Try again." });
});

it("the CTA config for browser previews", async () => {
  cta.mockResolvedValueOnce({ defaults: {}, templates: {} });
  expect(await loadShareCardCta()).toMatchObject({ success: true, data: { defaults: {}, templates: {} } });
  expect(cta).toHaveBeenCalledWith("db", undefined);
});
