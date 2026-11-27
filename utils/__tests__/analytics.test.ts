// captureEvent holds what fires before PostHog's init (a page view on mount, on a cold load),
// because posthog-js ignores a capture made before init, and sends it once init is done.

const capture = jest.fn();
jest.mock("posthog-js", () => ({ __esModule: true, default: { capture: (...a: unknown[]) => capture(...a) } }));
const user: { current: Record<string, unknown> | null } = { current: null };
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => user.current }));

function freshModule(): typeof import("../analytics") {
  let mod!: typeof import("../analytics");
  jest.isolateModules(() => {
    mod = require("../analytics");
  });
  return mod;
}

beforeEach(() => {
  capture.mockReset();
  user.current = null;
  delete (window as unknown as { __POSTHOG_BLOCKED?: boolean }).__POSTHOG_BLOCKED;
});

describe("captureEvent before and after PostHog init", () => {
  it("holds an event fired before init and sends it, in order, once init is done", () => {
    const { captureEvent, releaseEventsHeldUntilReady } = freshModule();
    captureEvent("spin_v1:page_view", { a: 1 });
    captureEvent("spin_v1:pull", { b: 2 });
    expect(capture).not.toHaveBeenCalled();

    releaseEventsHeldUntilReady();
    expect(capture.mock.calls).toEqual([
      ["spin_v1:page_view", { a: 1 }],
      ["spin_v1:pull", { b: 2 }],
    ]);
  });

  it("sends straight away after init, and releasing twice sends nothing twice", () => {
    const { captureEvent, releaseEventsHeldUntilReady } = freshModule();
    captureEvent("held", {});
    releaseEventsHeldUntilReady();
    releaseEventsHeldUntilReady();
    captureEvent("live", { c: 3 });
    expect(capture.mock.calls.map((c) => c[0])).toEqual(["held", "live"]);
  });

  it("still never holds, or sends, an internal test user's events", () => {
    user.current = { id: "u", email: "someone@dlogos.xyz" };
    const { captureEvent, releaseEventsHeldUntilReady } = freshModule();
    captureEvent("spin_v1:page_view", {});
    releaseEventsHeldUntilReady();
    expect(capture).not.toHaveBeenCalled();
  });

  it("keeps a bounded number when init never comes", () => {
    const { captureEvent, releaseEventsHeldUntilReady } = freshModule();
    for (let i = 0; i < 80; i++) captureEvent(`e${i}`, {});
    releaseEventsHeldUntilReady();
    expect(capture).toHaveBeenCalledTimes(50);
    expect(capture.mock.calls[0][0]).toBe("e0");
  });
});
