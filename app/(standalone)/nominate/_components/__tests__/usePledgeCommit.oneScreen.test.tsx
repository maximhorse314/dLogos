/**
 * THE ONE-SCREEN PLEDGE (2026-10-07, D6).
 *
 * The card form mounts before any pledge exists (Stripe's deferred-intent mode), so
 * nothing is prepared until the fan presses "Pledge $X". The press prepares, records
 * consent, confirms the card against the intent it just made, and waits. What is
 * pinned here is the hook's side of that: the order of the calls, what each refusal
 * stops, that a refusal never turns into a dead end, and the attempt-key rule the
 * server's idempotent reservation depends on (same terms reuse the key, changed terms
 * mint a new one).
 *
 * The Server Actions are mocked at their module; the chokepoint itself
 * (`prepareAndCommitPledge`) runs for real, so the order under test is the shipped one.
 */
import { act, renderHook } from "@testing-library/react";
import { usePledgeCommit } from "../hooks/usePledgeCommit";
import type { Show, Speaker } from "@/lib/nominate/data";
import type { BeneficiaryRead } from "../../_lib/beneficiary";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/app/_shared/lib/fanAccessToken", () => ({ fanAccessToken: async () => "access-token-for-tests-0000" }));

const calls: string[] = [];
const prepare = jest.fn();
const consent = jest.fn();
const outcome = jest.fn();
const note = jest.fn();

jest.mock("../../_lib/moneyActions", () => ({
  preparePledgeAction: (token: unknown, input: unknown) => prepare(token, input),
  affirmPledgeConsentAction: (token: unknown, input: unknown) => consent(token, input),
  pledgeOutcomeAction: (token: unknown, input: unknown) => outcome(token, input),
  notePledgeOutcomeAction: (input: unknown) => note(input),
  loadPledgeBeneficiaryAction: jest.fn(),
}));
jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));
import { noteFlowWrite } from "../islands/flowExit";

const beneficiary = {
  status: "ready",
  beneficiary: { assignment_id: "assign-1", organization: { id: "org-1", name: "Girls Who Code" } },
} as unknown as BeneficiaryRead;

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

const confirmedPledge = {
  id: "pledge-1",
  status: "confirmed",
  conditional_status: "active",
  total_amount_cents: 2_500,
  nominee_profile_id: speaker.profileId,
};

function intentFor(amountCents: number) {
  return {
    client_secret: `seti_${amountCents}_secret`,
    pledge_id: "pledge-1",
    intent_type: "setup" as const,
    expires_at: "2026-11-04T00:00:00.000Z",
    consent_text: `You pledge ${amountCents} cents.`,
  };
}

function mount(initial: { amountCents: number; onConfirmed?: jest.Mock }) {
  return renderHook(
    (props: { amountCents: number; onConfirmed?: jest.Mock }) =>
      usePledgeCommit({ speaker, show, beneficiary, amountCents: props.amountCents, isPublic: true, onConfirmed: props.onConfirmed }),
    { initialProps: initial },
  );
}

function confirmWith(result: { error?: { message?: string; code?: string } | null } = { error: null }) {
  return jest.fn(async (secret: string) => {
    calls.push(`confirm:${secret}`);
    return result;
  });
}

beforeEach(() => {
  calls.length = 0;
  note.mockReset();
  jest.mocked(noteFlowWrite).mockClear();
  prepare.mockReset().mockImplementation(async (_token: unknown, input: { amountCents: number }) => {
    calls.push(`prepare:${input.amountCents}`);
    return { success: true, data: intentFor(input.amountCents) };
  });
  consent.mockReset().mockImplementation(async () => {
    calls.push("consent");
    return { success: true, data: { recorded: true, receipt: { status: "queued" } } };
  });
  outcome.mockReset().mockImplementation(async () => {
    calls.push("await");
    return { success: true, data: { kind: "confirmed", pledge: confirmedPledge } };
  });
});

it("prepares nothing until the press", () => {
  const { result } = mount({ amountCents: 2_500 });
  expect(prepare).not.toHaveBeenCalled();
  expect(result.current.status).toBe("idle");
  expect(result.current.canSubmit).toBe(true);
});

it("runs prepare, consent, confirm with the new intent's secret, then waits, each with the fan's token", async () => {
  const onConfirmed = jest.fn();
  const { result } = mount({ amountCents: 2_500, onConfirmed });
  await act(async () => {
    await result.current.commit(confirmWith());
  });
  expect(calls).toEqual(["prepare:2500", "consent", "confirm:seti_2500_secret", "await"]);
  expect(prepare.mock.calls[0][0]).toBe("access-token-for-tests-0000");
  expect(prepare.mock.calls[0][1]).toEqual(expect.objectContaining({ podcast: "dwarkesh", guest: "demis-hassabis", organizationId: "org-1" }));
  expect(result.current.status).toBe("confirmed");
  expect(onConfirmed).toHaveBeenCalledWith(expect.objectContaining({ id: "pledge-1" }));
  expect(result.current.canSubmit).toBe(false);
  // Everything here was seen by the server, which captured it: nothing is forwarded.
  expect(note).not.toHaveBeenCalled();
});

it("states a refused prepare and never reaches consent or the card", async () => {
  prepare.mockImplementation(async () => ({ success: false, message: "Pledging is paused right now.", error: "pledge_saving_disabled" }));
  const { result } = mount({ amountCents: 2_500 });
  const confirm = confirmWith();
  await act(async () => {
    await result.current.commit(confirm);
  });
  expect(consent).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  expect(result.current.status).toBe("unavailable");
  expect(result.current.message).toBe("Pledging is paused right now.");
});

it("never confirms the card when consent is refused, and says the server's sentence", async () => {
  consent.mockImplementation(async () => ({ success: false, message: "Those terms do not match your pledge any more.", error: "consent_payload_mismatch" }));
  const { result } = mount({ amountCents: 2_500 });
  const confirm = confirmWith();
  await act(async () => {
    await result.current.commit(confirm);
  });
  expect(confirm).not.toHaveBeenCalled();
  expect(result.current.status).toBe("idle");
  expect(result.current.error).toBe("Those terms do not match your pledge any more.");
  expect(result.current.canSubmit).toBe(true);
});

it("leaves the fan on the step with Stripe's own message when the card is declined, and reports it to the server", async () => {
  const { result } = mount({ amountCents: 2_500 });
  await act(async () => {
    await result.current.commit(confirmWith({ error: { message: "Your card was declined.", code: "card_declined" } }));
  });
  expect(outcome).not.toHaveBeenCalled();
  expect(result.current.status).toBe("idle");
  expect(result.current.error).toBe("Your card was declined.");
  expect(result.current.canSubmit).toBe(true);
  expect(note).toHaveBeenCalledWith(expect.objectContaining({ event: "pledges_v1:refused", reason: "card", errorCode: "card_declined" }));
});

it("prepares again on a second press, with the amount on screen now", async () => {
  const { result, rerender } = mount({ amountCents: 2_500 });
  await act(async () => {
    await result.current.commit(confirmWith({ error: { message: "Your card was declined." } }));
  });
  rerender({ amountCents: 10_000 });
  await act(async () => {
    await result.current.commit(confirmWith());
  });
  expect(calls.filter((c) => c.startsWith("prepare"))).toEqual(["prepare:2500", "prepare:10000"]);
  const keys = prepare.mock.calls.map(([, input]) => input.attemptKey);
  // A changed term is a new attempt; the old key would hand back the old amount's intent.
  expect(keys[0]).not.toBe(keys[1]);
});

it("reuses the attempt key when a second press carries the same terms", async () => {
  const { result } = mount({ amountCents: 2_500 });
  await act(async () => {
    await result.current.commit(confirmWith({ error: { message: "Your card was declined." } }));
  });
  await act(async () => {
    await result.current.commit(confirmWith());
  });
  const keys = prepare.mock.calls.map(([, input]) => input.attemptKey);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

it("a refusal is not a dead end: the next press asks again", async () => {
  prepare.mockImplementationOnce(async () => ({ success: false, message: "Not now.", error: "x" }));
  const { result } = mount({ amountCents: 2_500 });
  await act(async () => {
    await result.current.commit(confirmWith());
  });
  expect(result.current.status).toBe("unavailable");
  expect(result.current.canSubmit).toBe(true);
  await act(async () => {
    await result.current.commit(confirmWith());
  });
  expect(result.current.status).toBe("confirmed");
  expect(result.current.error).toBeNull();
});

it("stops offering the button once the card is saved and the verdict read fails (unverified)", async () => {
  outcome.mockImplementation(async () => ({ success: false, message: "We could not load this pledge's status.", error: "pledge_status_failed" }));
  const { result } = mount({ amountCents: 2_500 });
  await act(async () => {
    await result.current.commit(confirmWith());
  });
  expect(result.current.status).toBe("confirming");
  expect(result.current.canSubmit).toBe(false);
  expect(note).toHaveBeenCalledWith(expect.objectContaining({ event: "pledges_v1:pending", verified: false }));
});

/*
 * THE FRAME'S FIRST PAINT. The card is one tree before and after its data, so the hook runs with
 * nothing (no pair, no beneficiary) until the step's data lands: it must read nothing, offer no
 * press and commit nothing, then take the data as it arrives (no state captured from the empty run).
 */
describe("before the step's data", () => {
  it("holds still on null data, then takes the data without a remount", async () => {
    const { result, rerender } = renderHook(
      (props: { ready: boolean }) =>
        usePledgeCommit({
          speaker: props.ready ? speaker : null,
          show: props.ready ? show : null,
          beneficiary: props.ready ? beneficiary : null,
          amountCents: props.ready ? 2_500 : null,
          isPublic: true,
        }),
      { initialProps: { ready: false } },
    );
    expect(result.current.beneficiaryState).toEqual({ status: "loading" });
    expect(result.current.canSubmit).toBe(false);
    await act(async () => {
      expect(await result.current.commit(jest.fn())).toBeNull();
    });
    expect(prepare).not.toHaveBeenCalled();

    rerender({ ready: true });
    expect(result.current.beneficiaryState.status).toBe("ready");
    expect(result.current.beneficiary?.organization.id).toBe("org-1");
    expect(result.current.canSubmit).toBe(true);
  });
});

/* The exits' write mark (`flowExit.ts`): the pledge's row exists once the prepare succeeds. */
describe("the flow's write mark", () => {
  it("is set once when the prepare succeeds, even if the card is then declined", async () => {
    const { result } = mount({ amountCents: 2_500 });
    await act(async () => {
      await result.current.commit(confirmWith({ error: { message: "Your card was declined.", code: "card_declined" } }));
    });
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });

  it("is not set when the prepare is refused", async () => {
    prepare.mockImplementation(async () => ({ success: false, message: "Pledging is paused right now.", error: "pledge_saving_disabled" }));
    const { result } = mount({ amountCents: 2_500 });
    await act(async () => {
      await result.current.commit(confirmWith());
    });
    expect(result.current.status).toBe("unavailable");
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });
});
