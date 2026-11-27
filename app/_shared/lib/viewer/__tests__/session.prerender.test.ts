/** @jest-environment node */
import jwt from "jsonwebtoken";

/**
 * A signed-in visit must not discard the page's save. Next's runtime prerender (the per-URL save
 * after a first visit, a runtime prefetch) resolves the cookie store; verifying the identity token
 * reads the clock (its expiry), and Next aborts a prerender that reads the clock ("used
 * `Date.now()` while prerendering"), so the save was thrown away. The session read waits for the
 * request (`connection()`) before it touches the cookie. Real `connection()` and Next's own `Date`
 * guard, inside Next's own stores; only the cookie store is stubbed.
 */
const SECRET = "test-secret";
process.env.DLOGOS_USER_COOKIE_SECRET = SECRET;
let cookieHeader = "";
jest.mock("next/headers", () => ({ cookies: async () => ({ toString: () => cookieHeader }) }));

// Next's server sets this global before its stores are made; jest has none.
import { AsyncLocalStorage } from "node:async_hooks";
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external") as typeof import("next/dist/server/app-render/work-async-storage.external");
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external") as typeof import("next/dist/server/app-render/work-unit-async-storage.external");
const { readSessionViewer } = require("../session") as typeof import("../session");

const realDate = Date;
beforeAll(() => {
  // The guard Next installs on its server: `Date.now()` / `new Date()` abort a prerender's controller.
  require("next/dist/server/node-environment-extensions/date");
});
afterAll(() => {
  globalThis.Date = realDate;
});

beforeEach(() => {
  const token = jwt.sign({ profile_id: "p1", email: "fan@example.com", x_handle: null }, SECRET, { expiresIn: 3600 });
  cookieHeader = `dlogos_user=${token}`;
});

/** Reads the session inside a Next work unit of this type; settles a few turns, then reports. */
async function readIn(type: "prerender-runtime" | "request") {
  const controller = new AbortController();
  const store = {
    type,
    phase: "render",
    renderSignal: controller.signal,
    controller,
    dynamicTracking: { dynamicAccesses: [], syncDynamicErrorWithStack: null },
  };
  let viewer: Awaited<ReturnType<typeof readSessionViewer>> | null = null;
  workAsyncStorage.run({ route: "/podcasts/[slug]/guests/[xHandle]" } as never, () =>
    workUnitAsyncStorage.run(store as never, () => {
      void readSessionViewer().then((v) => (viewer = v));
    }),
  );
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  return { viewer, aborted: controller.signal.aborted, reason: controller.signal.reason as unknown };
}

it("inside the runtime prerender, the session read waits for the request and never aborts the save", async () => {
  const { viewer, aborted, reason } = await readIn("prerender-runtime");
  expect(reason).toBeUndefined();
  expect(aborted).toBe(false);
  expect(viewer).toBeNull();
});

it("at request time, the session read answers with the signed-in viewer", async () => {
  const { viewer, aborted } = await readIn("request");
  expect(aborted).toBe(false);
  expect(viewer).toEqual({ identity: { profile_id: "p1", email: "fan@example.com", x_handle: null }, isAdmin: false, viewAsFan: false, favoritesPromptDismissed: false });
});

it("carries this account's favorites-prompt \"Not now\" from its cookie, and nobody else's", async () => {
  const base = cookieHeader;
  cookieHeader = `${base}; dlogos_favorites_prompt_dismissed=${encodeURIComponent("p2.p1")}`;
  expect(((await readIn("request")).viewer as { favoritesPromptDismissed: boolean } | null)?.favoritesPromptDismissed).toBe(true);
  cookieHeader = `${base}; dlogos_favorites_prompt_dismissed=p2`;
  expect(((await readIn("request")).viewer as { favoritesPromptDismissed: boolean } | null)?.favoritesPromptDismissed).toBe(false);
});
