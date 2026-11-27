/**
 * The vote a pledge or boost stands on, from the step's side (`useBackingVote`): an existing vote
 * writes nothing; a pledge's typed identity counts only once its email code checked out; a boost's
 * visitor gets a shallow session before the vote; a failure stops the press with a sentence.
 */
import { act, renderHook } from "@testing-library/react";
import { useBackingVote } from "../hooks/useBackingVote";
import { PLEDGE_TAKEOVER_COPY } from "@/lib/nominate/pledgeLogic";
import { BOOST_TAKEOVER_COPY } from "@/lib/nominate/boostLogic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";

const order: string[] = [];
const castBackingVoteAction = jest.fn();
jest.mock("../../_lib/actions", () => ({ castBackingVoteAction: (input: unknown) => castBackingVoteAction(input) }));
const shallowLoginEmail = jest.fn();
jest.mock("@/utils/auth/shallowLoginEmail", () => ({ shallowLoginEmail: (c: unknown) => shallowLoginEmail(c) }));
jest.mock("@/app/_shared/lib/fanAccessToken", () => ({ fanAccessToken: async () => "access-token-for-tests-0000" }));
const afterVote = jest.fn();
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: (...a: unknown[]) => afterVote(...a) }));
jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));
import { noteFlowWrite } from "../islands/flowExit";

const speaker = { key: "demis", slug: "demis-hassabis", name: "Demis Hassabis" } as unknown as LiveSpeaker;
const show = { key: "dwarkesh", slug: "dwarkesh", id: "pod-1", name: "Dwarkesh" } as unknown as LiveShow;
const fields = { firstName: "Jane", lastName: "Doe", email: "jane@example.com" };
const voted = { signatureId: "s1", inviteCode: "A", signatureNumber: 1, alreadySigned: false, votedFor: { slug: "demis-hassabis", handle: null, profileId: "x" }, shareAlias: null };

beforeEach(() => {
  order.length = 0;
  jest.clearAllMocks();
  shallowLoginEmail.mockImplementation(async () => {
    order.push("shallow");
    return { status: "signed_in" };
  });
  castBackingVoteAction.mockImplementation(async () => {
    order.push("vote");
    return { success: true, data: voted };
  });
});

it("writes nothing for a fan whose vote exists, and freezes the public choice", async () => {
  const { result } = renderHook(() => useBackingVote({ kind: "pledge", speaker, show, isPublic: true, viewer: { firstName: "J", lastName: "D", email: "j@d.e", hasVoted: true } }));
  expect(result.current.hasExistingVote).toBe(true);
  let ok = false;
  await act(async () => {
    ok = await result.current.ensure(null);
  });
  expect(ok).toBe(true);
  expect(castBackingVoteAction).not.toHaveBeenCalled();
  expect(result.current.status).toBe("done");
});

it("refuses a pledge's typed identity until its code checked out", async () => {
  const { result } = renderHook(() => useBackingVote({ kind: "pledge", speaker, show, isPublic: true, viewer: null }));
  expect(result.current.needsIdentity).toBe(true);
  await act(async () => {
    expect(await result.current.ensure(fields)).toBe(false);
  });
  expect(result.current.message).toBe(PLEDGE_TAKEOVER_COPY.identityVerificationRequired);
  await act(async () => {
    expect(await result.current.ensure(fields, { verifiedIdentity: true })).toBe(true);
  });
  expect(castBackingVoteAction).toHaveBeenCalledWith(expect.objectContaining({ kind: "pledge", firstName: "Jane", accessToken: "access-token-for-tests-0000" }));
  expect(afterVote).toHaveBeenCalledWith(voted, show);
  expect(result.current.status).toBe("done");
});

it("mints a boost visitor's shallow session before the vote, never a token", async () => {
  const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: false, viewer: null }));
  await act(async () => {
    await result.current.ensure(fields);
  });
  expect(order).toEqual(["shallow", "vote"]);
  expect(castBackingVoteAction).toHaveBeenCalledWith(expect.objectContaining({ kind: "boost", isPublic: false, accessToken: null }));
});

it("waits for the email code when a boost visitor's email has an account, then votes as that profile", async () => {
  shallowLoginEmail.mockImplementation(async () => {
    order.push("shallow");
    return { status: "code_sent", email: "jane@example.com", message: "This email has an account. We sent you a code." };
  });
  const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: null }));
  await act(async () => {
    expect(await result.current.ensure(fields)).toBe(false);
  });
  expect(result.current.codeSentTo).toBe("jane@example.com");
  expect(result.current.status).toBe("idle");
  expect(castBackingVoteAction).not.toHaveBeenCalled();

  act(() => result.current.clearCodeSent());
  await act(async () => {
    expect(await result.current.ensure(fields, { verifiedIdentity: true })).toBe(true);
  });
  expect(result.current.codeSentTo).toBeNull();
  expect(order).toEqual(["shallow", "vote"]);
  expect(result.current.status).toBe("done");
});

it("stops with a sentence when the vote is refused, and rolls the status back", async () => {
  castBackingVoteAction.mockResolvedValue({ success: false, data: null, error: "nominee_unresolvable", message: "x" });
  const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: { firstName: "J", lastName: "D", email: "j@d.e", hasVoted: false } }));
  await act(async () => {
    expect(await result.current.ensure(null)).toBe(false);
  });
  expect(result.current.status).toBe("failed");
  expect(result.current.message).toBe(BOOST_TAKEOVER_COPY.votingUnresolvable);
});

describe("voteExisted", () => {
  const signedIn = { firstName: "J", lastName: "D", email: "j@d.e", hasVoted: false };

  it("is false before any ensure", () => {
    const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: { ...signedIn, hasVoted: true } }));
    expect(result.current.voteExisted).toBe(false);
  });

  it("is true for a fan whose vote exists, without calling the action", async () => {
    const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: { ...signedIn, hasVoted: true } }));
    await act(async () => {
      expect(await result.current.ensure(null)).toBe(true);
    });
    expect(castBackingVoteAction).not.toHaveBeenCalled();
    expect(result.current.voteExisted).toBe(true);
  });

  it("is true when the action answers that the address had voted already", async () => {
    castBackingVoteAction.mockResolvedValue({ success: true, data: { ...voted, alreadySigned: true } });
    const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: null }));
    await act(async () => {
      expect(await result.current.ensure(fields)).toBe(true);
    });
    expect(castBackingVoteAction).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("done");
    expect(result.current.voteExisted).toBe(true);
  });

  it("is false after a new vote", async () => {
    const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: signedIn }));
    await act(async () => {
      expect(await result.current.ensure(null)).toBe(true);
    });
    expect(castBackingVoteAction).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("done");
    expect(result.current.voteExisted).toBe(false);
  });
});

/* The exits' write mark (`flowExit.ts`): a vote that landed marks history; a refused one does not. */
describe("the flow's write mark", () => {
  const signedIn = { firstName: "J", lastName: "D", email: "j@d.e", hasVoted: false };

  it("is set once when the backing vote lands", async () => {
    const { result } = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: signedIn }));
    await act(async () => {
      expect(await result.current.ensure(null)).toBe(true);
    });
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });

  it("is not set when the vote is refused, throws, or already existed", async () => {
    castBackingVoteAction.mockResolvedValueOnce({ success: false, data: null, error: "vote_failed", message: "x" });
    const refused = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: signedIn }));
    await act(async () => {
      expect(await refused.result.current.ensure(null)).toBe(false);
    });
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    castBackingVoteAction.mockRejectedValueOnce(new Error("network"));
    const thrown = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: signedIn }));
    await act(async () => {
      expect(await thrown.result.current.ensure(null)).toBe(false);
    });
    const existing = renderHook(() => useBackingVote({ kind: "boost", speaker, show, isPublic: true, viewer: { ...signedIn, hasVoted: true } }));
    await act(async () => {
      expect(await existing.result.current.ensure(null)).toBe(true);
    });
    expect(noteFlowWrite).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
