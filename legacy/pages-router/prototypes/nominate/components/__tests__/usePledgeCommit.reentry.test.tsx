/**
 * A6: "CHANGE MY PLEDGE" HAS TO BE SAFE TO PRESS.
 *
 * The founder's QA walked pay → "Change my pledge" → forward again and landed on a
 * healthy nomination reading as pledging-unavailable, with a terms-load failure
 * stacked on top of it. Two client-side defects made that reachable, and both are
 * pinned here:
 *
 *  1. DISARMING DID NOT CLEAR. Going back to the amount step unarms this hook, and
 *     `status`, `intent` and `message` all survived the round trip — so returning
 *     painted the PREVIOUS attempt's outcome, and a stale intent put the OLD
 *     amount's consent sentence beside the new amount.
 *  2. A REFUSAL WAS A DEAD END. The effect only re-ran when a TERM changed, so a
 *     prepare that failed for a reason unrelated to the terms (a 500, a dropped
 *     connection, a rate limit) could not be asked again at all.
 *
 * The prepare itself is mocked: what is under test is the hook's own lifecycle,
 * not the route.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { usePledgeCommit } from "../usePledgeCommit";
import type { Show, Speaker } from "../data";

const preparePledgeIntent = jest.fn();
let isPreparing = false;
let serverError: string | null = null;

jest.mock("@/hooks/usePodcastPledge", () => ({
  usePodcastPledge: () => ({
    preparePledgeIntent: (...args: unknown[]) => preparePledgeIntent(...args),
    recordConsent: jest.fn(),
    awaitPledgeOutcome: jest.fn(),
    isPreparing,
    error: serverError,
    /*
     * The hook's SYNCHRONOUS sentence. The real one is written before `setError`, so the
     * stub mirrors that by reading the same variable: a stub that returned null here
     * would test a hook the app does not have.
     */
    readLastError: () => serverError,
  }),
}));

const beneficiary = {
  assignment_id: "assign-1",
  organization: { id: "org-1", name: "Girls Who Code" },
};
jest.mock("@/components/podcast/pledging/useNominationBeneficiary", () => ({
  useNominationBeneficiary: () => ({ status: "ready", beneficiary }),
}));

/* The chokepoint reaches analytics and the network; only its prepare arm matters. */
jest.mock("@/lib/pledging/commitPledge", () => {
  const actual = jest.requireActual("@/lib/pledging/commitPledge");
  return {
    ...actual,
    preparePledgeAttempt: async (
      deps: { serverMessage?: () => string | null },
      input: { attemptKey: string; terms: { amountCents: number } }
    ) => {
      const intent = await preparePledgeIntent(input.attemptKey, input.terms.amountCents);
      if (!intent) return { kind: "refused", message: deps.serverMessage?.() ?? null };
      return { kind: "prepared", intent };
    },
  };
});

const speaker = {
  key: "demis",
  name: "Demis Hassabis",
  shortName: "Demis",
  handle: "demishassabis",
  slug: "demis-hassabis",
  profileId: "00000000-0000-4000-8000-0000000000aa",
  imageUrl: "",
} as unknown as Speaker;

const show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
} as unknown as Show;

function intentFor(amountCents: number, id = "seti_1") {
  return {
    client_secret: `${id}_secret`,
    pledge_id: "pledge-1",
    intent_type: "setup" as const,
    expires_at: "2026-11-04T00:00:00.000Z",
    consent_text: `You are pledging ${amountCents} cents.`,
  };
}

function mount(initial: { armed: boolean; amountCents: number }) {
  return renderHook(
    (props: { armed: boolean; amountCents: number }) =>
      usePledgeCommit({
        speaker,
        show,
        armed: props.armed,
        amountCents: props.amountCents,
        isPublic: true,
        surface: "nominate_page",
      }),
    { initialProps: initial }
  );
}

beforeEach(() => {
  preparePledgeIntent.mockReset();
  isPreparing = false;
  serverError = null;
});

describe("change my pledge, then forward again", () => {
  it("re-prepares from scratch with the new amount", async () => {
    preparePledgeIntent.mockImplementation(async (_key: string, cents: number) =>
      intentFor(cents)
    );
    const { result, rerender } = mount({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.consentText).toBe("You are pledging 2500 cents.");

    // "Change my pledge" — back to the amount step.
    rerender({ armed: false, amountCents: 2_500 });
    /*
     * THE STATE IS GONE, not merely stale. Nothing from the previous attempt may
     * paint the pay step on the way back in.
     */
    expect(result.current.status).toBe("idle");
    expect(result.current.intent).toBeNull();
    expect(result.current.consentText).toBeNull();

    // A new amount, then Continue.
    rerender({ armed: false, amountCents: 10_000 });
    rerender({ armed: true, amountCents: 10_000 });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.consentText).toBe("You are pledging 10000 cents.");
    // A changed term mints a new attempt key; the same one would hand back the
    // intent made for the old amount.
    const keys = preparePledgeIntent.mock.calls.map((call) => call[0]);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("re-prepares on the same amount, reusing the attempt key", async () => {
    preparePledgeIntent.mockImplementation(async (_key: string, cents: number) =>
      intentFor(cents)
    );
    const { result, rerender } = mount({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    rerender({ armed: false, amountCents: 2_500 });
    rerender({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("ready"));

    const keys = preparePledgeIntent.mock.calls.map((call) => call[0]);
    expect(keys).toHaveLength(2);
    /*
     * SAME KEY, deliberately: the server reservation is idempotent on it, so an
     * unchanged round trip is handed back the intent it already made rather than
     * reserving a second one.
     */
    expect(keys[0]).toBe(keys[1]);
  });

  /*
   * THE ONE THE FOUNDER ACTUALLY HIT. A refusal on the first pass used to survive
   * the round trip and repaint the refusal over a nomination that is fine.
   */
  it("never carries a previous refusal back into the pay step", async () => {
    preparePledgeIntent.mockResolvedValueOnce(null);
    serverError = null;
    const { result, rerender } = mount({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("unavailable"));

    rerender({ armed: false, amountCents: 2_500 });
    expect(result.current.status).toBe("idle");

    preparePledgeIntent.mockImplementation(async (_key: string, cents: number) =>
      intentFor(cents)
    );
    rerender({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.error).toBeNull();
  });
});

describe("a refused prepare", () => {
  it("can be asked again without changing the amount", async () => {
    preparePledgeIntent.mockResolvedValueOnce(null);
    const { result } = mount({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
    expect(preparePledgeIntent).toHaveBeenCalledTimes(1);

    preparePledgeIntent.mockImplementation(async (_key: string, cents: number) =>
      intentFor(cents)
    );
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(preparePledgeIntent).toHaveBeenCalledTimes(2);
    // Same key: a retry is the same attempt, not a second reservation.
    const keys = preparePledgeIntent.mock.calls.map((call) => call[0]);
    expect(keys[0]).toBe(keys[1]);
  });

  /*
   * `prepared` is what keeps a refusal from ALSO rendering the terms warning. The
   * two are different claims and the pay step used to show both.
   */
  it("is not 'prepared', so the terms warning cannot ride on it", async () => {
    preparePledgeIntent.mockResolvedValue(null);
    const { result } = mount({ armed: true, amountCents: 2_500 });
    await waitFor(() => expect(result.current.status).toBe("unavailable"));
    expect(result.current.prepared).toBe(false);
    expect(result.current.consentText).toBeNull();
  });
});
