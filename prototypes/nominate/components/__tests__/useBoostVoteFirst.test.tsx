/**
 * The boost takeover's vote-first hook (t123).
 *
 * The properties that differ from `usePledgeVoteFirst` are the point:
 *
 *  1. NO OTP. A typed name and email mint a SHALLOW identity (`shallowLoginEmail`,
 *     the sign form's own path) and the vote is written on it — no code, no
 *     verified capability. That is the product ruling: boost is guest checkout.
 *  2. ORDER. The mint runs BEFORE the vote, and only when the session holds no
 *     email — a signed-in fan (shallow or deep) mints nothing.
 *  3. Everything else is the pledge hook's: existing vote = success with no write,
 *     one toggle two writes, failure stops the submission with a sentence.
 */
import { act, renderHook } from "@testing-library/react";
import { useBoostVoteFirst } from "../useBoostVoteFirst";
import { BOOST_TAKEOVER_COPY as COPY } from "../boostLogic";
import type { Show, Speaker } from "../data";

const calls: string[] = [];

type VoteOutcome =
  | { ok: true; result: { alreadySigned: boolean } }
  | { ok: false; reason: "needs-auth" | "unresolvable" | "failed" | "needs-review" };

const commitVote = jest.fn(async (): Promise<VoteOutcome> => {
  calls.push("commitVote");
  return { ok: true, result: { alreadySigned: false } };
});
jest.mock("../commit", () => ({
  commitVote: (...args: unknown[]) => commitVote(...(args as [])),
}));

const shallowLoginEmail = jest.fn(async () => {
  calls.push("shallowLoginEmail");
  return { status: "signed_in" as const };
});
jest.mock("@/utils/auth/shallowLoginEmail", () => ({
  shallowLoginEmail: (...args: unknown[]) => shallowLoginEmail(...(args as [])),
}));

const authState: {
  userInfo: { email?: string; first_name?: string; last_name?: string } | null;
  isLoaded: boolean;
} = { userInfo: null, isLoaded: true };
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => authState,
}));

const quickVote = { hasVoted: false };
jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: () => quickVote,
}));

const speaker: Speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
  openCount: 1,
  totalVotes: 20,
};
const show: Show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
};
const typed = { firstName: "Jane", lastName: "Doe", email: "Jane@Example.com" };

function setup(isPublic = true) {
  const onVoted = jest.fn();
  const hook = renderHook(() => useBoostVoteFirst({ speaker, show, isPublic, onVoted }));
  return { hook, onVoted };
}

beforeEach(() => {
  calls.length = 0;
  commitVote.mockClear();
  shallowLoginEmail.mockClear();
  commitVote.mockImplementation(async () => {
    calls.push("commitVote");
    return { ok: true, result: { alreadySigned: false } };
  });
  shallowLoginEmail.mockImplementation(async () => {
    calls.push("shallowLoginEmail");
    return { status: "signed_in" as const };
  });
  authState.userInfo = null;
  authState.isLoaded = true;
  quickVote.hasVoted = false;
});

describe("the shallow identity mint (no OTP)", () => {
  it("mints a shallow session from typed fields, then writes the vote — in that order", async () => {
    const { hook, onVoted } = setup();
    let ok = false;
    await act(async () => {
      ok = await hook.result.current.ensure(typed);
    });
    expect(ok).toBe(true);
    expect(calls).toEqual(["shallowLoginEmail", "commitVote"]);
    expect(shallowLoginEmail).toHaveBeenCalledWith({
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@example.com",
    });
    expect(onVoted).toHaveBeenCalledWith(speaker, show);
    expect(hook.result.current.status).toBe("done");
  });

  it("writes the vote under the typed identity with the public listing", async () => {
    const { hook } = setup(true);
    await act(async () => {
      await hook.result.current.ensure(typed);
    });
    expect(commitVote).toHaveBeenCalledWith(
      expect.objectContaining({
        comment: "",
        user: { email: "jane@example.com", first_name: "Jane", last_name: "Doe" },
        listing: { isPublic: true, displayName: "Jane D." },
      })
    );
  });

  /*
   * THE 401 THE FIRST PROD-BUILD RUN HIT. `sync_existing_listing` is a VERIFIED-ONLY
   * branch of the signatures route (it edits a public record). A shallow session that
   * sends it is refused with "Verify your email before changing this vote's public
   * listing" — which is exactly what happened when the boost hook inherited the flag
   * from a `listing` that welded the two together. A boost vote must never ask for it.
   */
  it("never asks the route to sync an existing listing (that branch is verified-only)", async () => {
    const { hook } = setup(true);
    await act(async () => {
      await hook.result.current.ensure(typed);
    });
    const call = (commitVote.mock.calls as unknown as Array<[{ listing?: { syncExisting?: boolean } }]>)[0]?.[0];
    expect(call?.listing?.syncExisting).toBeUndefined();
  });

  it("mints nothing for a fan who already has a session, and votes on it", async () => {
    authState.userInfo = { email: "fan@example.com", first_name: "Ada", last_name: "Lovelace" };
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(null);
    });
    expect(shallowLoginEmail).not.toHaveBeenCalled();
    expect(commitVote).toHaveBeenCalledWith(
      expect.objectContaining({
        user: { email: "fan@example.com", first_name: "Ada", last_name: "Lovelace" },
      })
    );
  });

  it("asks who is boosting only for a visitor with no session at all", () => {
    expect(setup().hook.result.current.needsIdentity).toBe(true);
    authState.userInfo = { email: "fan@example.com" };
    expect(setup().hook.result.current.needsIdentity).toBe(false);
    authState.userInfo = null;
    authState.isLoaded = false;
    expect(setup().hook.result.current.needsIdentity).toBe(false);
  });
});

describe("idempotence and failure", () => {
  it("treats an existing vote as done and writes nothing", async () => {
    quickVote.hasVoted = true;
    authState.userInfo = { email: "fan@example.com" };
    const { hook, onVoted } = setup();
    let ok = false;
    await act(async () => {
      ok = await hook.result.current.ensure(null);
    });
    expect(ok).toBe(true);
    expect(calls).toEqual([]);
    expect(onVoted).toHaveBeenCalled();
  });

  it("counts a 409 already-signed as success", async () => {
    authState.userInfo = { email: "fan@example.com" };
    commitVote.mockImplementation(async () => ({ ok: true, result: { alreadySigned: true } }));
    const { hook } = setup();
    let ok = false;
    await act(async () => {
      ok = await hook.result.current.ensure(null);
    });
    expect(ok).toBe(true);
  });

  it("stops the submission with a sentence when the vote write fails", async () => {
    authState.userInfo = { email: "fan@example.com" };
    commitVote.mockImplementation(async () => ({ ok: false, reason: "failed" }));
    const { hook } = setup();
    let ok = true;
    await act(async () => {
      ok = await hook.result.current.ensure(null);
    });
    expect(ok).toBe(false);
    expect(hook.result.current.message).toBe(COPY.votingFailed);
  });

  it("names the unresolvable case apart, since a retry cannot fix it", async () => {
    authState.userInfo = { email: "fan@example.com" };
    commitVote.mockImplementation(async () => ({ ok: false, reason: "unresolvable" }));
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(null);
    });
    expect(hook.result.current.message).toBe(COPY.votingUnresolvable);
  });

  it("stops when the shallow mint itself throws, and writes no vote", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    shallowLoginEmail.mockImplementation(async () => {
      throw new Error("Sign-in failed");
    });
    const { hook } = setup();
    let ok = true;
    await act(async () => {
      ok = await hook.result.current.ensure(typed);
    });
    expect(ok).toBe(false);
    expect(commitVote).not.toHaveBeenCalled();
    expect(hook.result.current.message).toBe(COPY.votingFailed);
    expect(errorSpy).toHaveBeenCalledWith("[useBoostVoteFirst] could not record the vote:", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("refuses invalid typed fields before touching the network", async () => {
    const { hook } = setup();
    let ok = true;
    await act(async () => {
      ok = await hook.result.current.ensure({ firstName: "", lastName: "", email: "nope" });
    });
    expect(ok).toBe(false);
    expect(calls).toEqual([]);
  });
});
