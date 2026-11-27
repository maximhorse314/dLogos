/** @jest-environment node */
import type { ResolvedPage } from "@/services/shareCards/types";

/**
 * The gate end to end, through the real `requestShareImages` and `fireDraws` (in `after()`): in a request it
 * hands the page's missing default card and SEO default to the draw route in one post; inside a
 * prerender (its background work keeps the prerender's store) nothing is asked.
 */
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "secret";

const PAGE: ResolvedPage = {
  ref: { page: "podcast", ids: { podcast: "jre" } },
  podcast: { id: "p1", slug: "jre", name: "JRE", imageUrl: null },
  person: null,
  overrides: null,
  siteLabel: null,
  customTitle: null,
  ctaConfig: null,
  episode: null,
  poll: null,
};

jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => false }));
jest.mock("@/services/shareCards/resolve", () => ({ ...jest.requireActual("@/services/shareCards/resolve"), resolvePage: async () => PAGE }));
jest.mock("@/lib/share-templates/probe", () => ({ statShareImage: async () => ({ state: "missing", modifiedAt: null }) }));
const background: Array<() => unknown> = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => void background.push(task) }));

// Next's server sets this global before its work-unit store is made; jest has none.
import { AsyncLocalStorage } from "node:async_hooks";
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external") as typeof import("next/dist/server/app-render/work-unit-async-storage.external");
const { ShareImageGate } = require("../ShareImageGate") as typeof import("../ShareImageGate");

const fetchMock = jest.fn(async (..._a: unknown[]) => ({ ok: true, status: 202 }));
global.fetch = fetchMock as unknown as typeof fetch;

/** Render the gate inside a Next work unit of this type, and let its background work settle. */
async function renderIn(type: string) {
  // `after()`'s callback runs in the same work unit as the render that scheduled it.
  await workUnitAsyncStorage.run({ type, phase: "render" } as never, async () => {
    ShareImageGate({ pages: [{ ...PAGE.ref, seoDefault: "pdd" }] });
    while (background.length) await background.shift()!();
  });
}

it("asks for nothing inside a prerender", async () => {
  for (const type of ["prerender", "prerender-runtime", "prerender-ppr"]) await renderIn(type);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("in a request, posts the missing default card and SEO default in one draw request", async () => {
  await renderIn("request");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const { jobs } = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
  expect(jobs.map((j: { request: { image: string; theme?: string } }) => [j.request.image, j.request.theme ?? "light"])).toEqual([
    ["podcast.default", "light"],
    ["podcast.default", "dark"],
  ]);
});
