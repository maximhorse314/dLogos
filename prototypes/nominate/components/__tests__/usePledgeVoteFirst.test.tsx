/**
 * The identity mint (AR-1).
 *
 * Four properties are load-bearing here and none of them is visible from the step that
 * calls it:
 *
 *  1. VERIFIED IDENTITY. Typed email fields cannot mint a money-owning session. The OTP
 *     step proves the address before this hook is allowed to write the vote.
 *  2. IDEMPOTENCE. An existing signature is a SUCCESS. That is what makes it safe to
 *     write whenever the has-voted read is unresolved rather than having to know first.
 *  3. ONE TOGGLE, TWO WRITES. The public-name choice reaches the signature as
 *     `is_public` + a display name, so the vote's listing and the pledge's cannot
 *     disagree about the same person's choice.
 *  4. FAILURE STOPS THE SUBMISSION. Everywhere else a vote's consequences are
 *     best-effort; here the vote IS the precondition, so a failure returns false with a
 *     sentence rather than letting the fan meet a 401 on the payment step.
 *
 * `commitVote` is mocked because it reaches the network. The OTP boundary itself is
 * asserted here by the explicit `verifiedIdentity` capability.
 */
import { act, renderHook } from "@testing-library/react";
import { usePledgeVoteFirst } from "../usePledgeVoteFirst";
import { PLEDGE_TAKEOVER_COPY as COPY } from "../pledgeLogic";
import type { Show, Speaker } from "../data";

const calls: string[] = [];

/* The chokepoint's own union, so a test can hand back either arm. */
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

const authState: {
  userInfo: {
    email?: string;
    first_name?: string;
    last_name?: string;
    supabase_user_id?: string;
    dynamic_user_id?: string;
  } | null;
  isLoaded: boolean;
} = { userInfo: null, isLoaded: true };
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => authState,
}));

/*
 * The has-voted read the hook makes for itself. It reaches SWR and the network, so it is
 * stubbed — what matters here is the DECISION taken from it, which is whether a vote is
 * written at all.
 */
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
  const hook = renderHook(() =>
    usePledgeVoteFirst({ speaker, show, isPublic, onVoted })
  );
  return { hook, onVoted };
}

beforeEach(() => {
  calls.length = 0;
  commitVote.mockClear();
  commitVote.mockImplementation(async () => {
    calls.push("commitVote");
    return { ok: true, result: { alreadySigned: false } };
  });
  authState.userInfo = null;
  authState.isLoaded = true;
  quickVote.hasVoted = false;
});

describe("the verified identity boundary", () => {
  it("casts the vote only after typed identity has been verified", async () => {
    const { hook, onVoted } = setup();
    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });

    expect(calls).toEqual(["commitVote"]);
    expect(advanced).toBe(true);
    expect(onVoted).toHaveBeenCalledWith(speaker, show);
  });

  it("uses a known identity without signing anyone in again", async () => {
    authState.userInfo = {
      email: "held@example.com",
      first_name: "Held",
      last_name: "Person",
      supabase_user_id: "supabase-user-1",
    };
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(null);
    });

    expect(calls).toEqual(["commitVote"]);
    expect(commitVote).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ email: "held@example.com" }) })
    );
  });

  /*
   * THE OTP IS FOR AN ANONYMOUS FAN, and the contract is restated here rather than bent
   * back. It used to key on `supabase_user_id` alone, which asked whether a session's
   * Supabase id happened to be mirrored into localStorage — so a Dynamic deep login, and
   * any Supabase session whose id was never written back, were both emailed a code to
   * prove an address the auth layer had already verified. A signed-in fan is signed in.
   */
  it("asks for identity only from a visitor with no session at all", () => {
    const first = setup();
    expect(first.hook.result.current.needsIdentity).toBe(true);

    authState.userInfo = { email: "held@example.com", supabase_user_id: "supabase-user-1" };
    const supabaseSession = setup();
    expect(supabaseSession.hook.result.current.needsIdentity).toBe(false);

    authState.userInfo = { email: "legacy@example.com", dynamic_user_id: "dynamic-user-1" };
    const deepCustom = setup();
    expect(deepCustom.hook.result.current.needsIdentity).toBe(false);

    authState.userInfo = { email: "shallow@example.com" };
    const shallow = setup();
    expect(shallow.hook.result.current.needsIdentity).toBe(false);
  });

  /* An unread auth state resolves toward asking, which is the conservative direction: a
     visitor with no session must never slip past the one step that proves an address. */
  it("asks while the auth state has not been read yet", () => {
    authState.isLoaded = false;
    authState.userInfo = { email: "held@example.com", supabase_user_id: "supabase-user-1" };
    expect(setup().hook.result.current.needsIdentity).toBe(true);
  });

  it("refuses typed identity that has not completed verification", async () => {
    const { hook } = setup();
    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await hook.result.current.ensure(typed);
    });
    expect(advanced).toBe(false);
    expect(commitVote).not.toHaveBeenCalled();
    expect(hook.result.current.message).toBe(COPY.identityVerificationRequired);
  });
});

describe("what the vote is told", () => {
  it("normalizes the typed identity the way both writes need it", async () => {
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });

    expect(commitVote).toHaveBeenCalledWith(
      expect.objectContaining({ user: expect.objectContaining({ email: "jane@example.com" }) })
    );
  });

  /*
   * ONE TOGGLE, TWO WRITES. The pledge's `is_public` is sent by the commit chokepoint;
   * this is the other half, and without it the vote would be listed under the chokepoint's
   * own default no matter what the fan chose.
   */
  it("carries the public-name choice onto the signature", async () => {
    const { hook } = setup(true);
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(commitVote).toHaveBeenCalledWith(
      expect.objectContaining({
        // `syncExisting` because the pledge fan is VERIFIED (OTP) — the boost hook must
        // not send it (its own suite pins that); the route 401s a shallow session on it.
        listing: { isPublic: true, displayName: "Jane D.", syncExisting: true },
      })
    );
  });

  it("carries a private choice as Anonymous, matching the vote form's convention", async () => {
    const { hook } = setup(false);
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(commitVote).toHaveBeenCalledWith(
      expect.objectContaining({
        listing: { isPublic: false, displayName: "Anonymous", syncExisting: true },
      })
    );
  });

  /* A pledge is not a comment. The step does not grow a second purpose. */
  it("casts the vote bare", async () => {
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(commitVote).toHaveBeenCalledWith(expect.objectContaining({ comment: "" }));
  });
});

describe("a vote that already exists", () => {
  /*
   * THE LIVE DEFECT. A fan already listed as a voter pressed Continue and was told "We
   * could not record your vote, so nothing was pledged." The write is not harmless for
   * them: a pledge-path vote carries `sync_existing_listing`, and against an existing
   * signature the route demands a Supabase-verified profile that owns the row, answering
   * 401 or 403 otherwise — which the chokepoint raises, and which arrives as a failure to
   * do something that had already been done.
   */
  it("writes nothing at all when a signature already exists", async () => {
    quickVote.hasVoted = true;
    authState.userInfo = {
      email: "voter@example.com",
      first_name: "Ankit",
      supabase_user_id: "supabase-user-1",
    };
    const { hook, onVoted } = setup();

    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await hook.result.current.ensure(null);
    });

    expect(advanced).toBe(true);
    expect(commitVote).not.toHaveBeenCalled();
    expect(hook.result.current.message).toBeNull();
    /* The precondition is met, so the flow may treat it as met: `done` is what freezes the
       public-name toggle, which cannot change an existing signature's listing anyway. */
    expect(hook.result.current.status).toBe("done");
    expect(onVoted).toHaveBeenCalledWith(speaker, show);
  });

  it("skips the write on the verified path too, so a code never buys a second vote", async () => {
    quickVote.hasVoted = true;
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(commitVote).not.toHaveBeenCalled();
  });

  it("reports the existing vote, so a caller can decide without reading it twice", () => {
    quickVote.hasVoted = true;
    expect(setup().hook.result.current.hasExistingVote).toBe(true);
  });

  /* The read answering "no" is the only thing that lets a write happen, so it is pinned
     from the other side as well. */
  it("still writes when no signature is known", async () => {
    authState.userInfo = { email: "held@example.com", supabase_user_id: "supabase-user-1" };
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(null);
    });
    expect(commitVote).toHaveBeenCalledTimes(1);
  });
});

describe("failure and idempotence", () => {
  /*
   * THE RACE THE READ CANNOT CLOSE. A signature created between the read and the press
   * comes back as a 409 (or an `already_signed` body), which the chokepoint reports as
   * `alreadySigned` — and the requirement is that a vote EXISTS, not that this request
   * created it. This is also what lets the flow write whenever the read is unresolved.
   */
  it("treats an existing signature as success", async () => {
    commitVote.mockImplementation(async () => ({
      ok: true,
      result: { alreadySigned: true },
    }));
    const { hook, onVoted } = setup();
    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(advanced).toBe(true);
    expect(onVoted).toHaveBeenCalled();
  });

  it("refuses to advance when the vote could not be written, and says so", async () => {
    commitVote.mockImplementation(async () => ({ ok: false, reason: "failed" }));
    const { hook, onVoted } = setup();
    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(advanced).toBe(false);
    expect(hook.result.current.message).toBe(COPY.votingFailed);
    expect(onVoted).not.toHaveBeenCalled();
  });

  /*
   * A refusal is only useful if it names what to do. "Check your details and try again"
   * over an auth failure points at the wrong thing, so the auth reason carries the
   * sentence about proving the address instead.
   */
  it("names an auth refusal as one, rather than as a retryable failure", async () => {
    commitVote.mockImplementation(async () => ({ ok: false, reason: "needs-auth" }));
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(hook.result.current.message).toBe(COPY.identityVerificationRequired);
  });

  /* The one reason a retry cannot fix gets its own sentence. */
  it("keeps an unresolvable pairing apart from a retryable failure", async () => {
    commitVote.mockImplementation(async () => ({
      ok: false,
      reason: "unresolvable",
    }));
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.ensure(typed, { verifiedIdentity: true });
    });
    expect(hook.result.current.message).toBe(COPY.votingUnresolvable);
  });

  it("refuses fields it would not accept, without touching the network", async () => {
    const { hook } = setup();
    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await hook.result.current.ensure({
        firstName: "",
        lastName: "",
        email: "nope",
      });
    });
    expect(advanced).toBe(false);
    expect(commitVote).not.toHaveBeenCalled();
  });

  it("says nothing can be voted for without a pair", async () => {
    const { result } = renderHook(() =>
      usePledgeVoteFirst({ speaker, show: null, isPublic: true })
    );
    let advanced: boolean | undefined;
    await act(async () => {
      advanced = await result.current.ensure(typed);
    });
    expect(advanced).toBe(false);
    expect(result.current.message).toBe(COPY.votingUnresolvable);
    expect(commitVote).not.toHaveBeenCalled();
  });
});
