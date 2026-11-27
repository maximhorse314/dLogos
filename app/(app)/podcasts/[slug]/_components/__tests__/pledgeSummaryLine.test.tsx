/** @jest-environment node */
/**
 * The pledge-summary line's live hole: a failed live read keeps the cached figure (the line keeps
 * its box), a read that answers "no pledges" draws no line, and a show without pledges in the cache
 * draws nothing and no hole.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** The live statement's answer (`services/podcasts` `getPodcastLive`): the show's money rows now. */
const readTotals = jest.fn();
jest.mock("next/server", () => ({ connection: async () => {} }));
jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/podcasts", () => ({ getPodcastLive: () => readTotals() }));

import { PledgeSummaryLine } from "../hero/PledgeSummaryLine";
import { loadLivePledgeSummary } from "../../_lib/loaders/bundles";

const CACHED = { totalAmountCents: 120_000, nominationCount: 3 };
let n = 0;

function modelWith(cached: typeof CACHED | null) {
  const podcast = { id: `pod-${++n}`, slug: `show-${n}` };
  return { podcast, routeSlug: podcast.slug, viewer: null, data: { pledgeSummary: async () => cached } } as never;
}

/** The live statement with these nominations' money on the show. */
const totals = (rows: Array<{ amountCents: number }>) => ({
  counts: { nominees: 0, votes: 0, topics: 0 },
  pledges: rows.map((r, i) => ({ podcast_id: "pod", nominee_profile_id: `p${i}`, nominee_slug: null, total_amount_cents: r.amountCents, backer_count: 1 })),
  hidden: [],
  activity: { rows: [], nextCursor: null },
});

/** The hole's content, as the resume renders it: the Suspense boundary's child, awaited. */
async function renderHole(model: never): Promise<{ fallback: string; content: string }> {
  const boundary = (await PledgeSummaryLine({ model } as never)) as ReactElement<{ fallback: ReactElement; children: ReactElement }>;
  const live = boundary.props.children;
  const content = await (live.type as (props: unknown) => Promise<ReactElement | null>)(live.props);
  return { fallback: renderToStaticMarkup(boundary.props.fallback), content: content ? renderToStaticMarkup(content) : "" };
}

beforeEach(() => {
  readTotals.mockReset();
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("loadLivePledgeSummary", () => {
  it("tells a failed read (null) from a show without pledges ({ summary: null })", async () => {
    readTotals.mockRejectedValueOnce(new Error("Supabase 502"));
    await expect(loadLivePledgeSummary("a")).resolves.toBeNull();
    readTotals.mockResolvedValueOnce(totals([]));
    await expect(loadLivePledgeSummary("b")).resolves.toEqual({ summary: null });
    readTotals.mockResolvedValueOnce(totals([{ amountCents: 500 }]));
    await expect(loadLivePledgeSummary("c")).resolves.toEqual({ summary: { totalAmountCents: 500, nominationCount: 1 } });
  });
});

describe("PledgeSummaryLine", () => {
  it("keeps the line with the cached figure when the live read fails", async () => {
    readTotals.mockRejectedValueOnce(new Error("Supabase 502"));
    const { fallback, content } = await renderHole(modelWith(CACHED));
    expect(content).toBe(fallback);
    expect(content).toContain("$1,200");
    expect(content).toContain("data-skeleton-target=\"pledge-line\"");
  });

  it("shows the live figure when the read answers", async () => {
    readTotals.mockResolvedValueOnce(totals([{ amountCents: 150_000 }, { amountCents: 5_000 }]));
    const { content } = await renderHole(modelWith(CACHED));
    expect(content).toContain("$1,550");
  });

  it("draws no line when the live read answers that the show has no pledges", async () => {
    readTotals.mockResolvedValueOnce(totals([]));
    const { content } = await renderHole(modelWith(CACHED));
    expect(content).toBe("");
  });

  it("draws nothing, and no hole, for a show without pledges in the cache", async () => {
    await expect(PledgeSummaryLine({ model: modelWith(null) } as never)).resolves.toBeNull();
    await expect(PledgeSummaryLine({ model: modelWith({ totalAmountCents: 0, nominationCount: 0 }) } as never)).resolves.toBeNull();
    expect(readTotals).not.toHaveBeenCalled();
  });
});
