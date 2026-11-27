/** @jest-environment node */
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";

/**
 * The pledges `fit` holes read only at request time. Next's runtime prerender (run after every
 * render) resolves the cookie store, so without `connection()` first the hole would start its
 * service-role reads there, and Next rejects them when the prerender ends ("[pledges] list
 * failed: During prerendering, fetch() rejects…"). Real `connection()`, inside Next's own stores.
 */
const listBackerPledges = jest.fn(async (..._a: unknown[]) => []);
const getBackerPledgeDetail = jest.fn(async (..._a: unknown[]) => null);
const getSelectedBackerPledgeDetail = jest.fn(async (..._a: unknown[]) => null);
jest.mock("@/services/pledges", () => ({
  listBackerPledges: (...a: unknown[]) => listBackerPledges(...a),
  getBackerPledgeDetail: (...a: unknown[]) => getBackerPledgeDetail(...a),
  getSelectedBackerPledgeDetail: (...a: unknown[]) => getSelectedBackerPledgeDetail(...a),
}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));

// Next's server sets this global before its stores are made; jest has none.
import { AsyncLocalStorage } from "node:async_hooks";
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external") as typeof import("next/dist/server/app-render/work-async-storage.external");
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external") as typeof import("next/dist/server/app-render/work-unit-async-storage.external");
const { pledgeScreenViewerHoles, pledgesViewerHoles } = require("../viewerHoles") as typeof import("../viewerHoles");

const VIEWER = { identity: { profile_id: "p1", email: "fan@example.com" }, isAdmin: false, viewAsFan: false } as unknown as SessionViewer;
const PLEDGE_ID = "00000000-0000-4000-8000-000000000001";

/** Answer the `fit` hole inside a Next work unit of this type; settles a few turns, then reports. */
async function fitIn(type: string, render: ReturnType<typeof pledgesViewerHoles>) {
  const signal = new AbortController().signal;
  let settled = false;
  workAsyncStorage.run({ route: "/pledges" } as never, () =>
    workUnitAsyncStorage.run({ type, phase: "render", renderSignal: signal } as never, () => {
      void Promise.resolve(render({ id: "fit" }, VIEWER)).then(() => (settled = true));
    }),
  );
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  return settled;
}

beforeEach(() => jest.clearAllMocks());

it("the list's fit reads nothing inside the runtime prerender, and reads at request time", async () => {
  expect(await fitIn("prerender-runtime", pledgesViewerHoles(Promise.resolve({})))).toBe(false);
  expect(listBackerPledges).not.toHaveBeenCalled();
  expect(getSelectedBackerPledgeDetail).not.toHaveBeenCalled();

  expect(await fitIn("request", pledgesViewerHoles(Promise.resolve({})))).toBe(true);
  expect(listBackerPledges).toHaveBeenCalledWith("db", { profileId: "p1" });
  // The pledge it opens on is read beside the list, not after it.
  expect(getSelectedBackerPledgeDetail).toHaveBeenCalledWith("db", { profileId: "p1", selected: null });
});

it("the list's fit opens on a well-formed deep link, and ignores a malformed one", async () => {
  await fitIn("request", pledgesViewerHoles(Promise.resolve({ pledge: PLEDGE_ID })));
  expect(getSelectedBackerPledgeDetail).toHaveBeenLastCalledWith("db", { profileId: "p1", selected: PLEDGE_ID });
  await fitIn("request", pledgesViewerHoles(Promise.resolve({ pledge: "x'; drop" })));
  expect(getSelectedBackerPledgeDetail).toHaveBeenLastCalledWith("db", { profileId: "p1", selected: null });
});

it("a pledge screen's fit reads nothing inside the runtime prerender, and reads at request time", async () => {
  const params = Promise.resolve({ id: PLEDGE_ID });
  expect(await fitIn("prerender-runtime", pledgeScreenViewerHoles("complete", params))).toBe(false);
  expect(getBackerPledgeDetail).not.toHaveBeenCalled();

  expect(await fitIn("request", pledgeScreenViewerHoles("complete", params))).toBe(true);
  expect(getBackerPledgeDetail).toHaveBeenCalledWith("db", { profileId: "p1", pledgeId: PLEDGE_ID });
});
