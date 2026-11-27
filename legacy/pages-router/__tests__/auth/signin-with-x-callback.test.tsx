import "@testing-library/jest-dom";
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

// ---- Module mocks ----
// `replace`, not `push`: the SUT's every terminal navigation uses
// router.replace so a browser Back never lands a fan on this callback again.
const replace = jest.fn();
jest.mock("next/router", () => ({
  useRouter: () => ({ replace, pathname: "/auth/signin-with-x-callback" }),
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
jest.mock("@/utils/utils", () => ({
  getHighResTwitterAvatar: (u: string) => u,
  formatTwitterHandle: (h: string | undefined) =>
    h ? h.replace(/^@/, "").toLowerCase() : null,
  createXAvatarFilename: () => "avatar.jpg",
}));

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
import SigninWithXCallback, {
  __resetSigninWithXCallbackGuardForTests,
} from "@/pages/pages/auth/signin-with-x-callback";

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
  __resetSigninWithXCallbackGuardForTests();
});

const sessionWithEmail = {
  data: {
    session: {
      user: {
        id: "auth-user-1",
        email: "elon@x.com",
        user_metadata: {
          user_name: "elonmusk",
          name: "Elon Musk",
          avatar_url: null,
        },
      },
    },
  },
  error: null,
};

describe("signin-with-x-callback — pending sign resume (happy path)", () => {
  it("POSTs the signature, clears the intent, and redirects to returnTo", async () => {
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

    render(<SigninWithXCallback />);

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
      email: "elon@x.com",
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

  it("INCLUDES the comment when the pending intent carried one", async () => {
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

    render(<SigninWithXCallback />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body as string)).toEqual({
      first_name: "Elon",
      last_name: "Musk",
      email: "elon@x.com",
      is_public: true,
      comment: "Bring him on — long overdue!", // trimmed
    });
  });

  it("falls back to the original returnTo flow when no pending sign exists", async () => {
    getSession.mockResolvedValueOnce(sessionWithEmail);
    getPendingSign.mockReturnValueOnce(null);

    render(<SigninWithXCallback />);

    await waitFor(() => expect(authenticate).toHaveBeenCalled());
    expect(fetchMock).not.toHaveBeenCalled();
    // returnTo localStorage is unset; default "/" with auth=x query is the existing behaviour
    expect(replace).toHaveBeenCalledWith(expect.stringMatching(/^\/(\?.*auth=x.*)?$/));
  });

  it("renders an inline email form when X didn't share an email", async () => {
    const sessionNoEmail = {
      data: {
        session: {
          user: {
            id: "auth-user-2",
            email: null,
            user_metadata: {
              user_name: "naval",
              name: "Naval Ravikant",
              avatar_url: null,
            },
          },
        },
      },
      error: null,
    };

    getSession.mockResolvedValueOnce(sessionNoEmail);
    getPendingSign.mockReturnValue({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "guest",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/guest",
      expiresAt: Date.now() + 60000,
    });

    render(<SigninWithXCallback />);

    await waitFor(() =>
      expect(screen.getByText(/add your email to complete signing/i)).toBeInTheDocument()
    );
    expect(screen.getByPlaceholderText(/you@example\.com/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits the inline email form and completes the signature", async () => {
    const sessionNoEmail = {
      data: {
        session: {
          user: {
            id: "auth-user-2",
            email: null,
            user_metadata: {
              user_name: "naval",
              name: "Naval Ravikant",
              avatar_url: null,
            },
          },
        },
      },
      error: null,
    };

    getSession.mockResolvedValueOnce(sessionNoEmail);
    getPendingSign.mockReturnValue({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "guest",
      isPublic: true,
      comment: null,
      returnTo: "/podcasts/test/guests/guest",
      expiresAt: Date.now() + 60000,
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    render(<SigninWithXCallback />);

    const input = await screen.findByPlaceholderText(/you@example\.com/i);
    fireEvent.change(input, { target: { value: "naval@nav.al" } });
    fireEvent.click(screen.getByRole("button", { name: /complete signing/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({
      email: "naval@nav.al",
      first_name: "Naval",
      last_name: "Ravikant",
    });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).not.toHaveProperty("source");
    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    expect(setPendingPostSignEngage).toHaveBeenCalledWith({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "guest",
    });
    expect(replace).toHaveBeenCalledWith("/podcasts/test/guests/guest");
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

    render(<SigninWithXCallback />);

    await waitFor(() => expect(clearPendingSign).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith("/podcasts/test/guests/elonmusk");
  });
});

/*
 * THE REGRESSION, matching the Google callback's suite for the same proven
 * shape: this page's mount effect has been observed running its full body
 * more than once for a single real sign-in round trip in a production
 * build. `returnTo` is a destructive read, so an unguarded second
 * invocation falls back to `"/"` and its `push` wins the race.
 */
describe("signin-with-x-callback — the effect firing more than once (RED without the guard)", () => {
  it("pushes to returnTo exactly once even when the mount effect runs twice", async () => {
    getSession.mockResolvedValue(sessionWithEmail);
    getPendingSign.mockReturnValue(null);
    localStorage.setItem("returnTo", "/nominate");

    render(<SigninWithXCallback />);
    await waitFor(() => expect(authenticate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));

    const secondCallbackModule = await import("@/pages/pages/auth/signin-with-x-callback");
    const SecondInstance = secondCallbackModule.default;
    render(<SecondInstance />);
    await new Promise((resolve) => setTimeout(resolve, 20));

    // The mocked profile lookup returns no existing rows, so this path is
    // "no X handle on file yet" and carries ?auth=x — the exact shape the
    // "falls back to the original returnTo flow" test above tolerates with
    // a regex; here the destination is pinned exactly, since the whole
    // point is proving there is only ONE push and it goes to the RIGHT
    // place rather than the "/" an unguarded second invocation defaults to.
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith("/nominate?auth=x");
    expect(authenticate).toHaveBeenCalledTimes(1);
  });
});
