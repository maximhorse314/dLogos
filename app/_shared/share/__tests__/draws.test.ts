/** @jest-environment node */
/**
 * Handing draws to the draw route (`app/_shared/share/draws.ts`): signed with a key derived from
 * the service-role secret, posted to this deployment's own origin, never in demo mode, while
 * building or inside a prerender, once per image while a draw is in flight from this instance; and
 * the callers' helpers run after the response, through the share-card service.
 */
const afterQueue: Array<() => Promise<unknown>> = [];
jest.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => void afterQueue.push(task) }));
const callService = jest.fn();
jest.mock("@/lib/services/callService", () => ({ callService: (...a: unknown[]) => callService(...a) }));
const dueDraws = jest.fn(async (images: Array<{ request: unknown } | null>, opts: { force?: boolean } = {}) =>
  images.filter(Boolean).map((i) => ({ request: i!.request, force: !!opts.force })),
);
jest.mock("@/services/shareCards", () => ({
  ...jest.requireActual("@/services/shareCards/keys"),
  dueDraws: (...a: [never, never]) => dueDraws(...a),
  requestShareImages: "requestShareImages",
  storedShareImageRequestsByIds: "storedShareImageRequestsByIds",
  voteShareImageRequests: "voteShareImageRequests",
}));
const demo = { on: false };
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => demo.on }));

// Next's server sets this global before its work-unit store is made; jest has none.
import { AsyncLocalStorage } from "node:async_hooks";
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external") as typeof import("next/dist/server/app-render/work-unit-async-storage.external");
const { DRAW_IN_FLIGHT_MS, DRAW_KEY_HEADER, drawKey, drawLater, drawOrigin, drawVoteShareImages, fireDraws, isDrawKey, redrawStoredShareImages } = require("@/app/_shared/share/draws") as typeof import("@/app/_shared/share/draws");
const { drawJobKey } = require("@/services/shareCards/keys") as typeof import("@/services/shareCards/keys");

const ENV = { ...process.env };
let fetchMock: jest.Mock;

beforeEach(() => {
  process.env = { ...ENV, SUPABASE_SERVICE_ROLE_KEY: "secret" };
  delete process.env.VERCEL_ENV;
  delete process.env.VERCEL_URL;
  delete process.env.VERCEL_BRANCH_URL;
  delete process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  fetchMock = jest.fn(async () => ({ ok: true, status: 202 }));
  global.fetch = fetchMock as unknown as typeof fetch;
  afterQueue.length = 0;
  callService.mockReset();
  demo.on = false;
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  // Each test starts past every earlier test's in-flight window.
  jest.setSystemTime(Date.now() + 10 * DRAW_IN_FLIGHT_MS * (++clock));
});
afterEach(() => {
  jest.useRealTimers();
});
let clock = 0;
afterAll(() => {
  process.env = ENV;
});

const job = { request: { ref: { page: "podcast" as const, ids: { podcast: "jre" } }, image: "podcast.default" as const } };

it("accepts only its own key", () => {
  expect(drawKey()).toMatch(/^[0-9a-f]{64}$/);
  expect(isDrawKey(drawKey())).toBe(true);
  expect(isDrawKey("nope")).toBe(false);
  expect(isDrawKey(null)).toBe(false);
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  expect(isDrawKey("anything")).toBe(false);
});

it("posts to the production domain, a preview's own URL, or the local server", () => {
  expect(drawOrigin()).toBe("http://localhost:3000");
  process.env.VERCEL_URL = "dlogos-abc.vercel.app";
  expect(drawOrigin()).toBe("https://dlogos-abc.vercel.app");
  process.env.VERCEL_ENV = "production";
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "dlogos.xyz";
  expect(drawOrigin()).toBe("https://dlogos.xyz");
});

it("posts the jobs with the key (and Vercel's bypass when set)", async () => {
  process.env.VERCEL_AUTOMATION_BYPASS_SECRET = "bypass";
  await fireDraws([job]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
  expect(url).toBe("http://localhost:3000/api/v2/share-images/draw");
  expect(init.headers[DRAW_KEY_HEADER]).toBe(drawKey());
  expect(init.headers["x-vercel-protection-bypass"]).toBe("bypass");
  expect(JSON.parse(String(init.body))).toEqual({ jobs: [job] });
});

it("does nothing for no jobs, in demo mode, or while building", () => {
  fireDraws([]);
  demo.on = true;
  fireDraws([job]);
  demo.on = false;
  process.env.NEXT_PHASE = "phase-production-build";
  fireDraws([job]);
  expect(fetchMock).not.toHaveBeenCalled();
});

/** Run `fn` inside a Next work unit of this type, as a render or a prerender would. */
const inWorkUnit = (type: string, fn: () => void) => workUnitAsyncStorage.run({ type, phase: "render" } as never, fn);

it("never fires inside a prerender (Next would reject the fetch), and fires in a request", () => {
  for (const type of ["prerender", "prerender-runtime", "prerender-ppr", "prerender-legacy", "prerender-client", "validation-client"]) inWorkUnit(type, () => fireDraws([job]));
  expect(fetchMock).not.toHaveBeenCalled();
  inWorkUnit("request", () => fireDraws([job]));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("a prerender does not hold the image: the request render after it still asks", () => {
  inWorkUnit("prerender-runtime", () => fireDraws([job]));
  inWorkUnit("request", () => fireDraws([job]));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("asks once for an image while its draw is in flight from this instance, and again after", () => {
  const sameImage = { request: { ...job.request, theme: "light" as const } };
  fireDraws([job, sameImage]);
  fireDraws([sameImage]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)).jobs).toHaveLength(1);
  jest.advanceTimersByTime(DRAW_IN_FLIGHT_MS);
  fireDraws([job]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("always sends a forced draw (the hub's Regenerate, an override save)", () => {
  fireDraws([{ ...job, force: true }]);
  fireDraws([{ ...job, force: true }]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("frees an image whose ask failed, so the next render asks again", async () => {
  const log = jest.spyOn(console, "warn").mockImplementation(() => {});
  fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
  await expect(fireDraws([job])).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledWith("share cards: the draw route was not reached", { error: "draw route answered 503" });
  fireDraws([job]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  log.mockRestore();
});

it("keys a draw by what it draws: no theme is light, ids in any order", () => {
  const a = { request: { ref: { page: "nomination" as const, ids: { podcast: "jre", person: "ada" } }, image: "nomination.thoughtful" as const } };
  const b = { request: { ref: { page: "nomination" as const, ids: { person: "ada", podcast: "jre" } }, image: "nomination.thoughtful" as const, theme: "light" as const } };
  expect(drawJobKey(a)).toBe(drawJobKey(b));
  expect(drawJobKey(a)).not.toBe(drawJobKey({ request: { ...b.request, theme: "dark" } }));
  expect(drawJobKey(a)).not.toBe(drawJobKey({ ...a, compose: true }));
});

const image = (n: number) => ({ request: { ...job.request, param: String(n) }, url: `https://sb.test/${n}.jpg`, path: `${n}`, token: null });

it("drawLater resolves after the response and fires only what is due; a failed read is quiet", async () => {
  callService.mockResolvedValueOnce({ data: [image(1), null] });
  drawLater([job.request]);
  expect(callService).not.toHaveBeenCalled();
  await afterQueue[0]();
  expect(callService).toHaveBeenCalledWith("requestShareImages", { requests: [job.request] });
  expect(dueDraws).toHaveBeenCalledWith([image(1), null], {});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  callService.mockRejectedValueOnce(new Error("db down"));
  drawLater([job.request]);
  await expect(afterQueue[1]()).resolves.toBeUndefined();
  drawLater([]);
  expect(afterQueue).toHaveLength(2);
});

it("redraws every stored image of a page by ids, forced, after the response", async () => {
  callService.mockResolvedValueOnce({ data: [job.request] }).mockResolvedValueOnce({ data: [image(2)] });
  redrawStoredShareImages({ kind: "podcast", podcastId: "p1" });
  await afterQueue[0]();
  expect(callService.mock.calls[0]).toEqual(["storedShareImageRequestsByIds", { kind: "podcast", podcastId: "p1" }]);
  expect(dueDraws).toHaveBeenCalledWith([image(2)], { force: true });
});

it("a vote's images: the pair's requests, resolved, the due ones fired", async () => {
  callService.mockResolvedValueOnce({ data: [job.request] }).mockResolvedValueOnce({ data: [image(3)] });
  await drawVoteShareImages({ podcastId: "p1", nomineeProfileId: "n1" });
  expect(callService.mock.calls[0]).toEqual(["voteShareImageRequests", { podcastId: "p1", nomineeProfileId: "n1" }]);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  callService.mockResolvedValueOnce({ data: [] });
  await drawVoteShareImages({ podcastId: "p1", nomineeProfileId: "n1" });
  expect(callService).toHaveBeenCalledTimes(3);
});
