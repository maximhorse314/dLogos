/** @jest-environment node */
import type { OgResolution } from "@/services/shareCards";

/**
 * The og chain end to end, through the real `fireDraws` (run in `after()`, which keeps the render's work unit): the nomination page's
 * `generateMetadata` runs again in the runtime prerender Next follows each render with, and the
 * chain's missing images were posted to the draw route from there, a fetch Next rejects when the
 * prerender ends (`[opsRunner] background task failed … HANGING_PROMISE_REJECTION`, twice: one per
 * missing image). Inside a prerender nothing is asked; the request render of the same page asks.
 */
process.env.SUPABASE_SERVICE_ROLE_KEY = "secret";

const ref = { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } } as const;
const image = { url: "/gd.jpg", alt: null, request: null, width: 1200, height: 630 };
const missing = [
  { ref, image: "nomination.default" },
  { ref, image: "nomination.default", theme: "dark" },
] as unknown as OgResolution["missing"];

jest.mock("next/cache", () => ({ cacheLife: () => {} }));
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => false }));
jest.mock("@/services/shareCards/og", () => ({
  ...jest.requireActual("@/services/shareCards/og"),
  resolveOgImage: async () => ({ image, missing, failed: false }),
}));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
const background: Array<() => unknown> = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => void background.push(task) }));

// Next's server sets this global before its work-unit store is made; jest has none.
import { AsyncLocalStorage } from "node:async_hooks";
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external") as typeof import("next/dist/server/app-render/work-unit-async-storage.external");
const { loadOgImage } = require("../ogImage") as typeof import("../ogImage");

const fetchMock = jest.fn(async (..._a: unknown[]) => ({ ok: true, status: 202 }));
global.fetch = fetchMock as unknown as typeof fetch;

/** The page's head inside a Next work unit of this type; lets its background work settle. */
async function headIn(type: string) {
  // `after()`'s callback runs in the same work unit as the render that scheduled it.
  await workUnitAsyncStorage.run({ type, phase: "render" } as never, async () => {
    await loadOgImage(ref, {});
    while (background.length) await background.shift()!();
  });
}

it("asks for nothing from a prerender's head (the runtime prerender, a revalidation)", async () => {
  for (const type of ["prerender-runtime", "prerender"]) await headIn(type);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("the request render's head posts the missing images to the draw route, once", async () => {
  await headIn("request");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toMatch(/\/api\/v2\/share-images\/draw$/);
  expect(JSON.parse(String(init.body)).jobs).toHaveLength(2);
});
