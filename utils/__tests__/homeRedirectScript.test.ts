/** @jest-environment node */
// `/` sends a visitor the hint says is signed in to `/home` before the landing renders; the static
// page cannot read the session, so the hint decides. /home clears a stale hint (its board hole's `SignedOutHome`) and sends a signed-out hint back to `/`
// (`SIGNED_OUT_HOME_SCRIPT`); the
// script's own backstop skips a second hop in the same tab within the window, so it never loops.
import { HOME_REDIRECT_KEY, HOME_REDIRECT_SCRIPT, HOME_REDIRECT_WINDOW_MS, SIGNED_OUT_HOME_SCRIPT } from "@/utils/authHint";

function browser(cookie: string, { storage = new Map<string, string>(), storageThrows = false } = {}) {
  const replace = jest.fn();
  const sessionStorage = {
    getItem: (k: string) => {
      if (storageThrows) throw new Error("blocked");
      return storage.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (storageThrows) throw new Error("blocked");
      storage.set(k, v);
    },
  };
  const run = () =>
    new Function("document", "location", "window", HOME_REDIRECT_SCRIPT)({ cookie }, { search: "?ref=x", hash: "#top", replace }, { sessionStorage });
  return { replace, run, storage };
}

afterEach(() => jest.useRealTimers());

describe("HOME_REDIRECT_SCRIPT", () => {
  it("sends a hinted visitor to /home, keeping the query and hash", () => {
    const b = browser("a=1; dlogos_signed_in=1");
    b.run();
    expect(b.replace).toHaveBeenCalledWith("/home?ref=x#top");
  });

  it("leaves a visitor without the hint (or with a cleared one) on the landing", () => {
    for (const cookie of ["", "dlogos_signed_in=", "dlogos_signed_in=0", "xdlogos_signed_in=1"]) {
      const b = browser(cookie);
      b.run();
      expect([cookie, b.replace.mock.calls.length]).toEqual([cookie, 0]);
    }
  });

  it("never hops twice in one tab within the window (a stale hint /home failed to clear)", () => {
    jest.useFakeTimers({ now: 1_000_000 });
    const b = browser("dlogos_signed_in=1");
    b.run();
    b.run();
    expect(b.replace).toHaveBeenCalledTimes(1);
    expect(b.storage.get(HOME_REDIRECT_KEY)).toBe("1000000");
    jest.setSystemTime(1_000_000 + HOME_REDIRECT_WINDOW_MS);
    b.run();
    expect(b.replace).toHaveBeenCalledTimes(2);
  });

  it("still redirects when sessionStorage is blocked (the /home clear is the primary guard)", () => {
    const b = browser("dlogos_signed_in=1", { storageThrows: true });
    b.run();
    expect(b.replace).toHaveBeenCalledWith("/home?ref=x#top");
  });
});

describe("SIGNED_OUT_HOME_SCRIPT", () => {
  const run = (cookie: string) => {
    const replace = jest.fn();
    new Function("document", "location", SIGNED_OUT_HOME_SCRIPT)({ cookie }, { replace });
    return replace;
  };

  it("sends a visitor whose hint says signed out to the landing", () => {
    for (const cookie of ["", "dlogos_signed_in=", "dlogos_signed_in=0", "xdlogos_signed_in=1"]) expect([cookie, run(cookie).mock.calls]).toEqual([cookie, [["/"]]]);
  });

  it("leaves a hinted visitor on the dashboard (its holes check the session)", () => {
    expect(run("a=1; dlogos_signed_in=1").mock.calls).toEqual([]);
  });
});
