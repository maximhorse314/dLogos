/** @jest-environment node */
import { isValidElement, type ReactElement, type ReactNode } from "react";

const listFanActivity = jest.fn();
const loadRequestModel = jest.fn();
const cacheLife = jest.fn();
jest.mock("next/cache", () => ({ cacheLife: (profile: string) => cacheLife(profile) }));
jest.mock("next/navigation", () => ({ unstable_rethrow: jest.fn() }));
// The swap actions' guard reads the request: a fresh IP per test keeps the rate limit out of the way.
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
jest.mock("@/utils/serverIdentity", () => ({ readServerIdentity: () => null }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/discovery", () => ({ listFanActivity: (...a: unknown[]) => listFanActivity(...a) }));
jest.mock("../requestModel", () => ({
  loadRequestModel: (...a: unknown[]) => loadRequestModel(...a),
  sectionTarget: (model: { profile: { slug: string } }) => ({ slug: model.profile.slug, view: "fan" }),
}));
jest.mock("@/app/_shared/lib/viewer/session", () => ({ readPageViewer: async () => null }));
jest.mock("../viewerHoles", () => ({ profileViewerHoles: () => () => null }));
// The speaker sections reach the browser auth client, whose cache timer would keep jest running.
jest.mock("../../_components/sections/SpeakerSections", () => ({ MEDIA_PAGE_SIZE: 6, mediaSubject: jest.fn() }));

import { loadFanActivity, ACTIVITY_LINK_MAX_PAGE } from "../loaders/fan";
import { loadFanActivityPages } from "../sectionActions";
import { ActivityMore } from "../../_components/islands/ActivityMore";

const TARGET = { slug: "fan-abc123", view: "fan" as const };
const activityRow = (page: number, i: number) => ({ activity_id: `p${page}-${i}`, activity_type: "petition_signing", activity_timestamp: "2026-10-01T00:00:00Z" });

/** A fan model whose feed has `total` rows; `fanActivity` records every page it is asked for. */
function fanModel(total: number) {
  const fanActivity = jest.fn(async (page: number) => ({
    rows: Array.from({ length: Math.max(0, Math.min(10, total - (page - 1) * 10)) }, (_, i) => activityRow(page, i)),
    total,
    full: total - (page - 1) * 10 >= 10,
    year: 2026,
  }));
  return { fanActivity, model: { view: "fan", profile: { id: "prof-1", slug: TARGET.slug }, data: { fanActivity } } };
}

/** Every element in a rendered tree, depth first. */
function elements(node: ReactNode): ReactElement[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const children = (node.props as { children?: ReactNode }).children;
  return [node, ...elements(children)];
}

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": `50.0.0.${++ipSeq}` });
  jest.spyOn(console, "log").mockImplementation(() => {});
});

/** A feed row of the discovery core (a hidden pair's never comes back: SQL leaves it out). */
const feedRow = (id: string) => ({
  id,
  rawId: id,
  kind: "podcast_favorite",
  createdAt: "2026-10-01T00:00:00.000Z",
  actor: { id: "prof-1", name: "Fan", username: null, xHandle: null, slug: null, imageUrl: null },
  podcast: { id: "s1", slug: "bankless", name: "Bankless", imageUrl: null },
  nominee: null,
  topic: null,
  detail: null,
  platform: null,
  mediaType: null,
});

describe("the fan activity loader", () => {
  it("reads exactly the page it is asked for, ten rows a page", async () => {
    listFanActivity.mockResolvedValueOnce({ rows: [feedRow("a")], total: 147, full: false });
    const page = await loadFanActivity("prof-1", true, 3, "fan-loader-1");
    expect(listFanActivity).toHaveBeenCalledTimes(1);
    expect(listFanActivity).toHaveBeenCalledWith({}, { profileId: "prof-1", page: 3, perPage: 10 });
    expect(page.total).toBe(147);
    expect(page.rows).toEqual([expect.objectContaining({ activity_id: "a", activity_type: "podcast_favorite", podcast_slug: "bankless" })]);
  });

  it("holds a failed read for seconds, not as an empty feed for 5 minutes, and renders it empty this once", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    listFanActivity.mockRejectedValueOnce(new Error("canceling statement due to statement timeout"));
    await expect(loadFanActivity("prof-4", true, 1, "fan-loader-4")).resolves.toEqual({ rows: [], total: 0, full: false, year: 0 });
    expect(cacheLife).toHaveBeenCalledWith("seconds");
    expect(error).toHaveBeenCalledWith("[profile] fan activity failed; held for seconds", expect.objectContaining({ slug: "fan-loader-4" }));
  });

  it("reads nothing for an unclaimed profile", async () => {
    await expect(loadFanActivity("prof-2", false, 1, "fan-loader-2")).resolves.toMatchObject({ rows: [], total: 0 });
    expect(listFanActivity).not.toHaveBeenCalled();
  });
});

describe("the activity tab's Show more action", () => {
  it("reads only the next page and hands its footer the page after", async () => {
    const { fanActivity, model } = fanModel(147);
    loadRequestModel.mockResolvedValue(model);
    const tree = await loadFanActivityPages(TARGET, JSON.stringify({ from: 3, to: 3 }));
    expect(fanActivity.mock.calls).toEqual([[3]]);
    const all = elements(tree);
    expect(all.filter((el) => (el.props as { activity?: { activity_id: string } }).activity)).toHaveLength(10);
    const footer = all.find((el) => el.type === ActivityMore);
    expect(footer?.props).toMatchObject({ next: 4, hasMore: true });
  });

  it("ends the list on the last page the feed has", async () => {
    const { model } = fanModel(25);
    loadRequestModel.mockResolvedValue(model);
    const footer = elements(await loadFanActivityPages(TARGET, JSON.stringify({ from: 3, to: 3 }))).find((el) => el.type === ActivityMore);
    expect(footer?.props).toMatchObject({ next: 4, hasMore: false });
  });

  it("ends the list on a short page even when the total says more", async () => {
    const fanActivity = jest.fn(async (page: number) => ({ rows: [activityRow(page, 0), activityRow(page, 1)], total: 500, full: false, year: 2026 }));
    loadRequestModel.mockResolvedValue({ view: "fan", profile: { id: "prof-1", slug: TARGET.slug }, data: { fanActivity } });
    const footer = elements(await loadFanActivityPages(TARGET, JSON.stringify({ from: 4, to: 4 }))).find((el) => el.type === ActivityMore);
    expect(footer?.props).toMatchObject({ hasMore: false });
  });

  it("keeps going after a page whose hidden rows were taken out", async () => {
    const fanActivity = jest.fn(async (page: number) => ({ rows: [activityRow(page, 0)], total: 500, full: true, year: 2026 }));
    loadRequestModel.mockResolvedValue({ view: "fan", profile: { id: "prof-1", slug: TARGET.slug }, data: { fanActivity } });
    const footer = elements(await loadFanActivityPages(TARGET, JSON.stringify({ from: 4, to: 4 }))).find((el) => el.type === ActivityMore);
    expect(footer?.props).toMatchObject({ next: 5, hasMore: true });
  });

  it("has no last page: Show more keeps appending one page until the feed ends", async () => {
    const { fanActivity, model } = fanModel(500);
    loadRequestModel.mockResolvedValue(model);
    const footer = elements(await loadFanActivityPages(TARGET, JSON.stringify({ from: 30, to: 30 }))).find((el) => el.type === ActivityMore);
    expect(fanActivity.mock.calls).toEqual([[30]]);
    expect(footer?.props).toMatchObject({ next: 31, hasMore: true });
  });

  it("reads the pages after the first once for a ?activity_page= arrival, clamped to the link's last page", async () => {
    const { fanActivity, model } = fanModel(5000);
    loadRequestModel.mockResolvedValue(model);
    const footer = elements(await loadFanActivityPages(TARGET, JSON.stringify({ from: 2, to: 99 }))).find((el) => el.type === ActivityMore);
    expect(ACTIVITY_LINK_MAX_PAGE).toBe(20);
    expect(fanActivity.mock.calls.map(([page]) => page)).toEqual(Array.from({ length: ACTIVITY_LINK_MAX_PAGE - 1 }, (_, i) => i + 2));
    expect(footer?.props).toMatchObject({ next: ACTIVITY_LINK_MAX_PAGE + 1, hasMore: true });
  });

  it("reads a span starting past the link's last page as its first page only", async () => {
    const { fanActivity, model } = fanModel(5000);
    loadRequestModel.mockResolvedValue(model);
    await loadFanActivityPages(TARGET, JSON.stringify({ from: 25, to: 40 }));
    expect(fanActivity.mock.calls).toEqual([[25]]);
  });

  it.each([{ from: 1, to: 1 }, { from: 4, to: 3 }, { from: "x", to: 2 }])("refuses %j without a read", async (state) => {
    const { fanActivity, model } = fanModel(147);
    loadRequestModel.mockResolvedValue(model);
    await expect(loadFanActivityPages(TARGET, JSON.stringify(state))).resolves.toBeNull();
    expect(fanActivity).not.toHaveBeenCalled();
  });

  it("refuses, through guard, a state that is not JSON, a malformed target, and a request over the swap limit", async () => {
    const { fanActivity, model } = fanModel(147);
    loadRequestModel.mockResolvedValue(model);
    await expect(loadFanActivityPages(TARGET, "{not json")).resolves.toBeNull();
    await expect(loadFanActivityPages({ slug: "", view: "fan" }, JSON.stringify({ from: 2, to: 2 }))).resolves.toBeNull();
    await expect(loadFanActivityPages({ ...TARGET, view: "admin" } as never, JSON.stringify({ from: 2, to: 2 }))).resolves.toBeNull();
    expect(fanActivity).not.toHaveBeenCalled();
    for (let i = 0; i < 120; i++) await loadFanActivityPages(TARGET, "{}");
    await expect(loadFanActivityPages(TARGET, JSON.stringify({ from: 2, to: 2 }))).resolves.toBeNull();
    expect(fanActivity).not.toHaveBeenCalled();
  });

  it("refuses a speaker view", async () => {
    const { fanActivity, model } = fanModel(147);
    loadRequestModel.mockResolvedValue({ ...model, view: "speaker" });
    await expect(loadFanActivityPages(TARGET, JSON.stringify({ from: 2, to: 2 }))).resolves.toBeNull();
    expect(fanActivity).not.toHaveBeenCalled();
  });
});
