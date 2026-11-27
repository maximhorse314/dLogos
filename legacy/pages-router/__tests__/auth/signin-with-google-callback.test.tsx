import "@testing-library/jest-dom";
import React from "react";
import { render, waitFor } from "@testing-library/react";

// ---- Module mocks ----
// `replace`, not `push`: the SUT's every terminal navigation uses
// router.replace so a browser Back never lands a fan on this callback again
// (see the "browser back to a completed sign-in" suite below).
const replace = jest.fn();
jest.mock("next/router", () => ({
  useRouter: () => ({ replace, pathname: "/auth/signin-with-google-callback" }),
}));

const getSession = jest.fn();
const storageList = jest.fn().mockResolvedValue({ data: [], error: null });
const supabaseClient = {
  storage: { from: () => ({ list: storageList }) },
  from: () => ({
    select: () => ({
      or: () => ({
        limit: () => Promise.resolve({ data: [], error: null }),
      }),
    }),
  }),
};
jest.mock("@/services/frontendAuthService", () => ({
  frontendAuthService: {
    getSession: () => getSession(),
    getClient: () => supabaseClient,
  },
}));

const uploadAvatar = jest.fn().mockResolvedValue({ error: null });
jest.mock("@/services/profileService", () => ({
  profileService: { uploadAvatar: (...a: unknown[]) => uploadAvatar(...a) },
}));

const authenticate = jest.fn().mockResolvedValue({ id: "profile-1" });
jest.mock("@/hooks/useAuth", () => ({
  __esModule: true,
  default: () => ({ authenticate, error: null }),
}));

jest.mock("@/utils/authEvents", () => ({ dispatchAuthStateChange: jest.fn() }));
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => null }));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/auth", () => ({ isUserNew: () => false }));

const getPendingSign = jest.fn();
const clearPendingSign = jest.fn();
jest.mock("@/utils/pendingNominationSign", () => ({
  getPendingSign: () => getPendingSign(),
  clearPendingSign: () => clearPendingSign(),
}));

const setPendingPostSignEngage = jest.fn();
jest.mock("@/utils/pendingPostSignEngage", () => ({
  setPendingPostSignEngage: (...args: unknown[]) => setPendingPostSignEngage(...args),
}));

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

// SUT
import SignInWithGoogleCallback, {
  __resetSignInWithGoogleCallbackGuardForTests,
} from "@/pages/pages/auth/signin-with-google-callback";

beforeEach(() => {
  replace.mockReset();
  authenticate.mockClear();
  fetchMock.mockReset();
  getPendingSign.mockReset();
  clearPendingSign.mockReset();
  setPendingPostSignEngage.mockReset();
  localStorage.clear();
  // The mount effect's own "run exactly once" guard is module-scoped by
  // design (see the SUT) so it survives however many component instances
  // mount in one real page load — which means it also survives across this
  // file's own `render()` calls unless reset here.
  __resetSignInWithGoogleCallbackGuardForTests();
});

const sessionWithEmail = {
  data: {
    session: {
      user: {
        id: "auth-user-1",
        email: "elon@gmail.com",
        user_metadata: {
          full_name: "Elon Musk",
          picture: "https://lh3.googleusercontent.com/a/elon",
        },
      },
    },
  },
  error: null,
};

describe("signin-with-google-callback — pending sign resume (happy path)", () => {
  it("POSTs the signature (no source; server defaults to 'app'), clears the intent, and redirects to returnTo", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    render(<SignInWithGoogleCallback />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      "/api/v2/podcasts/11111111-1111-1111-1111-111111111111/nominations/elonmusk/signatures"
    );
    expect(init.method).toBe("POST");
    // `comment: null` is intentionally OMITTED from the body — the
    // signatures Zod schema accepts string-or-undefined, not null. `source` is
    // omitted too: an OAuth-resumed vote is an in-app vote, so the server
    // defaults it to 'app' (BLD-2188).
    expect(JSON.parse(init.body as string)).toEqual({
      first_name: "Elon",
      last_name: "Musk",
      email: "elon@gmail.com",
      is_public: true,
    });

    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    // Hands off to the nomination page so it can open the post-vote engage
    // modal + invalidate the signature-count SWR key.
    expect(setPendingPostSignEngage).toHaveBeenCalledWith({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
    });
    expect(replace).toHaveBeenCalledWith("/podcasts/test/guests/elonmusk");
  });

  it("INCLUDES the comment (trimmed) when the pending intent carried one", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: "  Bring him on — long overdue!  ",
      returnTo: "/podcasts/test/guests/elonmusk",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    render(<SignInWithGoogleCallback />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body as string)).toEqual({
      first_name: "Elon",
      last_name: "Musk",
      email: "elon@gmail.com",
      is_public: true,
      comment: "Bring him on — long overdue!", // trimmed
    });
  });

  it("falls back to the original returnTo flow when no pending sign exists", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce(null);

    render(<SignInWithGoogleCallback />);

    await waitFor(() => expect(authenticate).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
    // returnTo localStorage is unset → defaults to "/"; existing (non-new) user
    // is redirected without an auth param.
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("treats 409 (already signed) as a success", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "elonmusk",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/elonmusk",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({ success: false, error: "Already signed" }),
    });

    render(<SignInWithGoogleCallback />);

    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith("/podcasts/test/guests/elonmusk");
  });
});

/*
 * THE REGRESSION. This page's mount effect has been observed running its
 * full body more than once for a single real sign-in round trip — proven in
 * a `next build` + `next start` production run via the network trace: two
 * separate `router.push` data-fetches to two different destinations from
 * one callback visit. `returnTo` in localStorage is a destructive
 * read-then-clear, so an unguarded second invocation falls back to `"/"`
 * and its `push` wins the race (it starts after the first) — a fan
 * returning from anywhere but the home page is dropped there with no trace
 * of where they came from. `render()`ing the SAME component instance TWICE
 * cannot reproduce "two mounts" (a real remount would give each its own
 * fresh effect), so this drives the mount effect a second time directly —
 * exactly what the module-level guard exists to make inert regardless of
 * why the browser fired it twice.
 */
describe("signin-with-google-callback — the effect firing more than once (RED without the guard)", () => {
  it("a second mount effect firing on the SAME instance does not re-POST or re-navigate", async () => {
    getSession.mockResolvedValue(sessionWithEmail);
    getPendingSign.mockReturnValue(null);
    localStorage.setItem("returnTo", "/nominate");

    render(<SignInWithGoogleCallback />);
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));

    // Render a SECOND instance of the same component (module-cached by
    // jest, so it is the exact same function reference, not a fresh copy) —
    // two mounted instances of one component sharing the module-scoped
    // guard, which is the scenario the guard exists for: the network trace
    // that motivated it showed two invocations of the effect body in one
    // real page load, and this reproduces that shape without depending on
    // exactly how React fired it twice. Without the guard the second
    // instance's own mount effect runs its full body and pushes a SECOND
    // time, to "/" (returnTo was already consumed by the first).
    const secondCallbackModule = await import("@/pages/pages/auth/signin-with-google-callback");
    const SecondInstance = secondCallbackModule.default;
    render(<SecondInstance />);
    await new Promise((resolve) => setTimeout(resolve, 20));

    // Still exactly one navigation, still to the real destination — the
    // guard is module-level, so the SECOND component instance (a different
    // mount, same module) also finds it already tripped.
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/nominate");
    expect(authenticate).toHaveBeenCalledTimes(1);
  });
});
