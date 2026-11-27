/**
 * The client write chokepoint (S6).
 *
 * Four properties are load-bearing and each is mutation-tested: the call ORDER,
 * the refusal to submit without the server's own consent sentence, the fact that
 * a lagging webhook is not a failure once the card is saved, and that the local
 * mirror is written only for a pledge that actually exists.
 *
 * The three P2 calls are injected, so this suite exercises the real module
 * against fakes rather than a mock of the module.
 */
import {
  capturePledgeRefused,
  commitPledge,
  createPledgeAttemptKeyStore,
  isPledgeCommitRetryable,
  newPledgeAttemptKey,
  pledgeAttemptIdentity,
  preparePledgeAttempt,
  type CommitPledgeDeps,
  type LocalPledgeMirror,
  type PledgeEventContext,
  type PreparePledgePayload,
} from "@/lib/pledging/commitPledge";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import * as analytics from "@/utils/analytics";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
const captureEvent = analytics.captureEvent as jest.Mock;

const context: PledgeEventContext = {
  podcastId: "00000000-0000-4000-8000-000000000001",
  nomineeSlug: "demis-hassabis",
  nomineeProfileId: "11111111-1111-4111-8111-111111111111",
  xHandle: "@demishassabis",
  amountCents: 2_500,
  isPublic: true,
  surface: "engage_modal",
};

const intent: PreparedPledgeIntent = {
  client_secret: "seti_123_secret",
  pledge_id: "22222222-2222-4222-8222-222222222222",
  intent_type: "setup",
  expires_at: "2026-11-04T00:00:00.000Z",
  consent_text: "You authorize dLogos to charge $25.00 if the episode is published by Nov 4, 2026.",
};

const pledge = {
  id: intent.pledge_id,
  total_amount_cents: 2_500,
  fee_cents: 125,
  earmark_cents: 2_375,
  status: "confirmed",
  conditional_status: "active",
} as unknown as PledgeContract;

function makeDeps(overrides: Partial<CommitPledgeDeps> = {}) {
  const calls: string[] = [];
  const mirrored: LocalPledgeMirror[] = [];
  const deps: CommitPledgeDeps = {
    recordConsent: jest.fn(async () => {
      calls.push("consent");
      return true;
    }),
    confirmSetup: jest.fn(async () => {
      calls.push("confirmSetup");
      return {};
    }),
    awaitOutcome: jest.fn(async () => {
      calls.push("await");
      return { kind: "confirmed" as const, pledge };
    }),
    serverMessage: () => null,
    recordLocalPledge: (entry) => {
      calls.push("mirror");
      mirrored.push(entry);
    },
    ...overrides,
  };
  return { deps, calls, mirrored };
}

beforeEach(() => {
  captureEvent.mockClear();
});

describe("the attempt key", () => {
  it("is a well-formed v4 uuid, because the server validates it as one", () => {
    expect(newPledgeAttemptKey()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  /*
   * The reservation contract: the SAME submission re-entered must reuse the key
   * so the server hands back the SetupIntent it already made, and any CHANGED
   * term must mint a new one. Both halves, because either alone is a bug: never
   * reusing strands reservations, always reusing authorizes terms the fan did not
   * agree to.
   */
  const terms = {
    podcastId: context.podcastId,
    amountCents: 2_500,
    organizationId: "org-1",
    beneficiaryAssignmentId: "assign-1",
    isPublic: true,
    nomineeIdentifier: "demis-hassabis",
  };

  it("is stable for identical terms", () => {
    expect(pledgeAttemptIdentity(terms)).toBe(pledgeAttemptIdentity({ ...terms }));
  });

  it.each([
    ["amount", { amountCents: 5_000 }],
    ["organization", { organizationId: "org-2" }],
    ["beneficiary assignment", { beneficiaryAssignmentId: "assign-2" }],
    ["public toggle", { isPublic: false }],
    ["nominee", { nomineeIdentifier: "someone-else" }],
  ])("changes when the %s changes", (_label, patch) => {
    expect(pledgeAttemptIdentity({ ...terms, ...patch })).not.toBe(pledgeAttemptIdentity(terms));
  });
});

describe("preparing the attempt", () => {
  it("sends the conditional-only split, the attempt key and the picked beneficiary, never a free recipient", async () => {
    let sent: PreparePledgePayload | null = null;
    const out = await preparePledgeAttempt(
      {
        preparePledgeIntent: async (payload) => {
          sent = payload;
          return intent;
        },
      },
      {
        context,
        terms: {
          podcastId: context.podcastId,
          amountCents: 2_500,
          organizationId: "org-1",
          isPublic: true,
          nomineeIdentifier: "demis-hassabis",
        },
        attemptKey: "33333333-3333-4333-8333-333333333333",
      }
    );

    expect(out.kind).toBe("prepared");
    // D1: 0 now / 100 later, always. D4: the wire names WHICH of the nomination's own
    // beneficiaries the fan picked (the route refuses any other); it never carries a
    // free-form recipient.
    expect(sent).toEqual({
      total_amount_cents: 2_500,
      split_now_percent: 0,
      split_later_percent: 100,
      nominee_slug: "demis-hassabis",
      beneficiary_organization_id: "org-1",
      is_public: true,
      attempt_key: "33333333-3333-4333-8333-333333333333",
    });
    expect(Object.keys(sent ?? {})).not.toContain("recipient_organization_id");
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.prepared,
      expect.objectContaining({ podcast_id: context.podcastId, amount_cents: 2_500 })
    );
  });

  /*
   * The state this whole phase actually ships in. `pledge_saving_enabled` is
   * false, so the route answers with the kill-switch sentence and this is the
   * most likely outcome of every real pledge attempt in P5. The fan must read the
   * SERVER's sentence, and the refusal must reach the funnel.
   */
  it("surfaces the server's own sentence when saving is off, and counts the refusal", async () => {
    const out = await preparePledgeAttempt(
      {
        preparePledgeIntent: async () => null,
        serverMessage: () => "Pledging is paused right now.",
      },
      {
        context,
        terms: {
          podcastId: context.podcastId,
          amountCents: 2_500,
          organizationId: "org-1",
          isPublic: true,
        },
        attemptKey: "k",
      }
    );

    expect(out).toEqual({ kind: "refused", message: "Pledging is paused right now." });
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.refused,
      expect.objectContaining({ reason: "prepare" })
    );
  });

  it("does not announce a prepared attempt that was refused", async () => {
    await preparePledgeAttempt(
      { preparePledgeIntent: async () => null },
      {
        context,
        terms: { podcastId: context.podcastId, amountCents: 2_500, organizationId: "o", isPublic: true },
        attemptKey: "k",
      }
    );
    expect(captureEvent).not.toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.prepared,
      expect.anything()
    );
  });
});

describe("committing", () => {
  /*
   * THE ORDER IS THE CONTRACT: consent is affirmed before the card is touched,
   * and the confirmation is awaited after it. Asserted as a sequence rather than
   * three separate "was called" checks, because the bug this prevents is an order
   * change, which every individual call-count assertion would survive.
   */
  it("records consent, then saves the card, then waits", async () => {
    const { deps, calls } = makeDeps();
    const out = await commitPledge(deps, { intent, context });

    expect(calls).toEqual(["consent", "confirmSetup", "await", "mirror"]);
    expect(out.kind).toBe("confirmed");
  });

  it("echoes the server's stored sentence verbatim and composes nothing", async () => {
    const recordConsent = jest.fn(async () => true);
    const { deps } = makeDeps({ recordConsent });
    await commitPledge(deps, { intent, context });

    expect(recordConsent).toHaveBeenCalledWith({
      pledge_id: intent.pledge_id,
      consent_text: intent.consent_text,
    });
  });

  /*
   * The consent-echo invariant, from the other side. With no server sentence the
   * flow renders NO terms panel, so there is nothing the fan can have read, and
   * submitting would record an affirmation of something never shown. It must stop
   * BEFORE Stripe.
   */
  it("refuses to submit when the server sent no consent text, and never touches the card", async () => {
    const { deps, calls } = makeDeps();
    const out = await commitPledge(deps, {
      intent: { ...intent, consent_text: undefined },
      context,
    });

    expect(out.kind).toBe("consent-refused");
    expect(calls).toEqual([]);
    expect(deps.confirmSetup).not.toHaveBeenCalled();
    expect(deps.recordConsent).not.toHaveBeenCalled();
    expect(isPledgeCommitRetryable(out)).toBe(true);
  });

  it("stops at a refused consent without saving the card, and carries the server's sentence", async () => {
    const { deps, calls } = makeDeps({
      recordConsent: jest.fn(async () => false),
      serverMessage: () => "Those terms do not match your pledge any more.",
    });
    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({
      kind: "consent-refused",
      cardSaved: false,
      message: "Those terms do not match your pledge any more.",
    });
    expect(calls).not.toContain("confirmSetup");
  });

  it("reports a declined card with Stripe's own message and stays retryable", async () => {
    const { deps } = makeDeps({
      confirmSetup: jest.fn(async () => ({
        error: { message: "Your card was declined.", code: "card_declined" },
      })),
    });
    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({
      kind: "card-refused",
      cardSaved: false,
      message: "Your card was declined.",
      code: "card_declined",
    });
    expect(isPledgeCommitRetryable(out)).toBe(true);
    expect(deps.awaitOutcome).not.toHaveBeenCalled();
  });

  /*
   * THE STALL (live, 2026-08-18). `stripe.confirmSetup` REJECTS rather than resolving
   * `{ error }` for integration-level failures — a stranded <Elements>, a clientSecret
   * mismatch, a detached PaymentElement. The rejection used to propagate out of
   * `commitPledge`, so `usePledgeCommit.submit` never reached another `setStatus` and
   * the button latched on "Confirming your pledge" with retry disabled, forever.
   *
   * A thrown confirm is `card-refused` and NOT `cardSaved`, because an integration
   * error means Stripe never received a usable confirmation — the SetupIntent is left
   * at `requires_payment_method` with no `last_setup_error`. So retrying is correct,
   * and it is what re-prepares a fresh <Elements>.
   */
  it("turns a THROWN confirmSetup into a retryable refusal instead of rejecting", async () => {
    const { deps, calls } = makeDeps({
      confirmSetup: jest.fn(async () => {
        throw new Error("IntegrationError: the Element is no longer mounted.");
      }),
    });

    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({
      kind: "card-refused",
      cardSaved: false,
      message: "IntegrationError: the Element is no longer mounted.",
      code: "confirm_setup_threw",
    });
    // Retryable, and the wait was never entered — there is no pledge to wait for.
    expect(isPledgeCommitRetryable(out)).toBe(true);
    expect(deps.awaitOutcome).not.toHaveBeenCalled();
    // Consent was still recorded first: the order survives the failure. (The
    // throwing fake replaces the one that logs, so only "consent" is recorded.)
    expect(calls).toEqual(["consent"]);
    expect(deps.confirmSetup).toHaveBeenCalledTimes(1);
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.refused,
      expect.objectContaining({ reason: "card", error_code: "confirm_setup_threw" })
    );
  });

  it("turns a THROWN consent write into a refusal and never touches the card", async () => {
    const { deps } = makeDeps({
      recordConsent: jest.fn(async () => {
        throw new Error("network down");
      }),
    });

    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({ kind: "consent-refused", cardSaved: false });
    expect(isPledgeCommitRetryable(out)).toBe(true);
    expect(deps.confirmSetup).not.toHaveBeenCalled();
  });

  /*
   * Past `confirmSetup` the card may be saved, so a throwing poll must NOT become a
   * retryable failure — it takes `unverified` semantics, exactly like a failed read.
   */
  it("treats a THROWN outcome poll as unverified, so retry stays suppressed", async () => {
    const { deps } = makeDeps({
      awaitOutcome: jest.fn(async () => {
        throw new Error("fetch failed");
      }),
    });

    const out = await commitPledge(deps, { intent, context });

    expect(out.kind).toBe("pending");
    expect(out.cardSaved).toBe(true);
    expect(isPledgeCommitRetryable(out)).toBe(false);
    expect(out).toMatchObject({
      message: expect.stringContaining("Your card went through"),
    });
  });

  /*
   * THE DEFECT THIS REPLACES (§8.3-8). The card is saved and the webhook has not
   * landed. The old path called that a failed pledge and offered the same submit
   * button, which invites a fan to pledge twice for a card that already went
   * through.
   */
  it("treats a lagging confirmation as pending, not failure, and suppresses retry", async () => {
    const { deps, mirrored } = makeDeps({
      awaitOutcome: jest.fn(async () => ({
        kind: "pending" as const,
        message: "Your card is saved. We are still recording the pledge.",
      })),
    });
    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({ kind: "pending", cardSaved: true });
    expect(isPledgeCommitRetryable(out)).toBe(false);
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.pending,
      expect.objectContaining({ pledge_id: intent.pledge_id })
    );
    // No mirror: there is no confirmed pledge to mirror yet, and a local entry
    // claiming one would outlive nothing.
    expect(mirrored).toEqual([]);
  });

  it("announces a confirmed pledge with the figures the contract carries", async () => {
    const { deps, mirrored } = makeDeps();
    await commitPledge(deps, { intent, context });

    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.committed,
      expect.objectContaining({
        pledge_id: pledge.id,
        fee_cents: 125,
        earmark_cents: 2_375,
        conditional_status: "active",
        nominee_slug: "demis-hassabis",
        surface: "engage_modal",
      })
    );
    expect(mirrored).toEqual([
      {
        podcastId: context.podcastId,
        nomineeProfileId: context.nomineeProfileId,
        pledgeId: pledge.id,
        amountCents: 2_500,
      },
    ]);
  });

  it("returns the whole contract, so a summary can render state and not only amounts", async () => {
    const { deps } = makeDeps();
    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({
      kind: "confirmed",
      status: "confirmed",
      conditionalStatus: "active",
      cardSaved: true,
    });
    if (out.kind === "confirmed") expect(out.pledge).toBe(pledge);
  });

  it("works without the local mirror, which Track B owns", async () => {
    const { deps } = makeDeps({ recordLocalPledge: undefined });
    const out = await commitPledge(deps, { intent, context });
    expect(out.kind).toBe("confirmed");
  });

  it("keeps a reported failure retryable and claims nothing about the card", async () => {
    const { deps } = makeDeps({
      awaitOutcome: jest.fn(async () => ({
        kind: "failed" as const,
        message: "Your pledge could not be recorded. Nothing was charged.",
      })),
    });
    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({ kind: "failed", cardSaved: false });
    expect(isPledgeCommitRetryable(out)).toBe(true);
    // Narrowed rather than read through the union: a `confirmed` outcome carries
    // no message at all, so reaching for one unguarded would not compile.
    if (out.kind === "failed") expect(out.message).not.toMatch(/saved/i);
  });
});

describe("the refusal helper", () => {
  it("stamps the reason and the server's code onto one event name", () => {
    capturePledgeRefused(context, "vote-gate", "pledge_vote_required");
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.refused,
      expect.objectContaining({ reason: "vote-gate", error_code: "pledge_vote_required" })
    );
  });
});

describe("the attempt-key store (its ref behaviour)", () => {
  /*
   * P0's reservation contract, both halves. Never reusing strands reservations; always
   * reusing authorizes terms the fan did not agree to. This lived in a closure over a
   * ref inside a render body, where neither half could be checked.
   */
  it("reuses the key while the terms are unchanged", () => {
    let minted = 0;
    const store = createPledgeAttemptKeyStore(() => `key-${++minted}`);
    expect(store.resolve("a")).toBe("key-1");
    expect(store.resolve("a")).toBe("key-1");
    expect(store.resolve("a")).toBe("key-1");
    expect(minted).toBe(1);
  });

  it("mints a new key when the terms change", () => {
    let minted = 0;
    const store = createPledgeAttemptKeyStore(() => `key-${++minted}`);
    expect(store.resolve("a")).toBe("key-1");
    expect(store.resolve("b")).toBe("key-2");
    expect(minted).toBe(2);
  });

  /* Back to a previous set of terms is a NEW attempt, not the old reservation: the
     server may have consumed it, and reviving a spent key is not idempotency. */
  it("does not resurrect a superseded key", () => {
    let minted = 0;
    const store = createPledgeAttemptKeyStore(() => `key-${++minted}`);
    store.resolve("a");
    store.resolve("b");
    expect(store.resolve("a")).toBe("key-3");
  });

  it("defaults to minting real uuids", () => {
    expect(createPledgeAttemptKeyStore().resolve("a")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });
});

describe("an unverified confirmation read (C3)", () => {
  /*
   * The status READ failed past a saved card — a 500, a 401, a dropped connection. It
   * used to collapse into `failed`, which made it RETRYABLE and re-armed Confirm with
   * the card state unknown. The comment claiming the webhook was the only producer of
   * `failed` was simply wrong.
   */
  it("suppresses retry and says the card went through", async () => {
    const { deps, mirrored } = makeDeps({
      awaitOutcome: jest.fn(async () => ({
        kind: "unverified" as const,
        message: "Your card went through. We could not check whether the pledge finished recording.",
      })),
    });
    const out = await commitPledge(deps, { intent, context });

    expect(out).toMatchObject({ kind: "pending", cardSaved: true });
    expect(isPledgeCommitRetryable(out)).toBe(false);
    expect(mirrored).toEqual([]);
  });

  /* Told apart from an ordinary webhook lag in the funnel, so a spike in reads that
     never resolved is visible rather than hidden inside the lag number. */
  it("is distinguishable from a lagging webhook in the event", async () => {
    const { deps } = makeDeps({
      awaitOutcome: jest.fn(async () => ({ kind: "unverified" as const, message: "m" })),
    });
    await commitPledge(deps, { intent, context });
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.pending,
      expect.objectContaining({ verified: false })
    );
  });

  it("marks an ordinary pending as verified", async () => {
    const { deps } = makeDeps({
      awaitOutcome: jest.fn(async () => ({ kind: "pending" as const, message: "m" })),
    });
    await commitPledge(deps, { intent, context });
    expect(captureEvent).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.pledge.pending,
      expect.objectContaining({ verified: true })
    );
  });
});

describe("the local mirror's key (S7)", () => {
  /*
   * Profile-id-keyed or not at all. Without a nominee id the only key available is the
   * podcast, and a show-keyed entry would surface one nomination's pledge on every
   * nomination for that show. The mirror is a per-pledge claim, so a key it cannot
   * express is a refusal rather than a fallback.
   */
  it("declines to write when there is no nominee to key on", async () => {
    const { deps, mirrored } = makeDeps();
    const out = await commitPledge(deps, {
      intent,
      context: { ...context, nomineeProfileId: null },
    });
    expect(out.kind).toBe("confirmed");
    expect(mirrored).toEqual([]);
  });

  /* The pledge row's own nominee wins over the client's context: it is the server's
     answer about what was written. */
  it("prefers the confirmed pledge's own nominee id", async () => {
    const { deps, mirrored } = makeDeps({
      awaitOutcome: jest.fn(async () => ({
        kind: "confirmed" as const,
        pledge: { ...pledge, nominee_profile_id: "99999999-9999-4999-8999-999999999999" } as unknown as PledgeContract,
      })),
    });
    await commitPledge(deps, { intent, context });
    expect(mirrored[0]?.nomineeProfileId).toBe("99999999-9999-4999-8999-999999999999");
  });
});
