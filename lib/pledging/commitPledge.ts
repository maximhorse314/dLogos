import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";
import type {
  ConditionalPledgeStatus,
  PledgeContract,
  PledgeStatus,
  PreparedPledgeIntent,
} from "@/interfaces/pledge";

/**
 * THE CLIENT WRITE CHOKEPOINT for pledging (S6).
 *
 * There was none. The write was a three-call sequence — `preparePledgeIntent` →
 * `recordConsent` → `waitForPledgeConfirmation` — split across
 * `hooks/usePodcastPledge.ts` and a 1,215-line component, and the single point
 * every completed pledge passed through was `onConfirmed`, a PROP. So the order
 * was a convention, the attempt-key identity string lived inline in a render
 * body, and there was nowhere to hang analytics that every pledge surface would
 * inherit.
 *
 * Modelled on `lib/nomination/postNominationSignature.ts`, which owns the vote's
 * analytics, its Meta Pixel event, its favorites broadcast and its share-image
 * refresh for the same reason its own comment gives: a side effect that lives at
 * the chokepoint is structural, and one that lives at a call site is a thing
 * somebody has to remember. Every pledge event in `ANALYTICS_EVENTS.pledge` fires
 * from here and from nowhere else.
 *
 * WHAT THIS MODULE DOES NOT DO, deliberately:
 *  - It does not talk to Stripe or to our API directly. The P2-hardened calls
 *    are injected, so the module is the ORDER and the side effects, not a second
 *    integration. A takeover that reached past it would be the fragmentation this
 *    file exists to end.
 *  - It does not compose consent text. `commitPledge` echoes the server's own
 *    sentence and refuses to submit when the server sent none, which is the one
 *    behaviour that keeps the client out of the legal artifact.
 *  - It does not decide UI. It returns an outcome; the takeover renders it.
 */

/* ── The attempt key ───────────────────────────────────────────────── */

/**
 * The attempt key is validated as a uuid server-side, so every path has to
 * produce one. The other client-side uuid call sites fall back to a
 * timestamp-and-random string, which is fine for keys only our own code reads and
 * wrong for this one: it would be refused and the fan would be told their pledge
 * could not be prepared. `randomUUID` needs a secure context, which Stripe
 * requires anyway, so the fallback is for old browsers, not plain HTTP.
 *
 * Behaviour carried unchanged from `PhaseOnePledgeFlow.newAttemptKey`, which the
 * conditional suite pins on the wire.
 */
export function newPledgeAttemptKey(): string {
  // Read through a Partial: the lib type declares both members, so an `in` check
  // would narrow the fallback branch to `never` and stop compiling.
  const webCrypto: Partial<Crypto> | undefined = typeof crypto === "undefined" ? undefined : crypto;

  if (webCrypto?.randomUUID) return webCrypto.randomUUID();

  const bytes = new Uint8Array(16);
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  // Stamp the version and variant bits so this is a well-formed v4.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

/** What defines one checkout attempt. Every field is a term the fan is agreeing to. */
export interface PledgeAttemptTerms {
  podcastId: string;
  amountCents: number;
  organizationId: string;
  /** The beneficiary ASSIGNMENT, not just the organization: a re-assignment is new terms. */
  beneficiaryAssignmentId?: string | null;
  isPublic: boolean;
  /** Slug-first nominee identifier, exactly as it goes on the wire. */
  nomineeIdentifier?: string | null;
}

/**
 * The identity of one attempt, as a string.
 *
 * The server reserves an attempt row on the key and hands back the SetupIntent it
 * already made if we ask twice, so a retry of the SAME submission must reuse the
 * key while any changed term must mint a new one. Extracted from the render body
 * it used to live in so the components of "the same attempt" are stated once and
 * can be tested: the previous arrangement made the `is_public` toggle's effect on
 * idempotency a fact you had to read a `.join("::")` to discover.
 */
export function pledgeAttemptIdentity(terms: PledgeAttemptTerms): string {
  return [
    terms.podcastId,
    terms.amountCents,
    terms.organizationId,
    terms.beneficiaryAssignmentId ?? "",
    terms.isPublic ? "public" : "private",
    terms.nomineeIdentifier ?? "",
  ].join("::");
}

/* ── The mirror Track B owns (S7) ──────────────────────────────────── */

/**
 * What the local pledge mirror is told. Written through the injected writer
 * rather than imported, because `lib/pledging/localPledge.ts` is Track B's file
 * this phase; the shape is the seam and the wiring is one argument.
 */
export interface LocalPledgeMirror {
  podcastId: string;
  /**
   * NOT nullable, unlike the pledge row's own column. A mirror entry keyed on the
   * show alone would show one nomination's pledge on every nomination for that show,
   * so the chokepoint declines to write rather than widening the key (S7).
   */
  nomineeProfileId: string;
  pledgeId: string;
  amountCents: number;
}

/**
 * The attempt-key store, extracted so its REF BEHAVIOUR is testable.
 *
 * The rule it encodes is P0's reservation contract: the same submission re-entered
 * must reuse its key so the server hands back the SetupIntent it already made, and
 * any changed term must mint a new one. That was previously a closure over a ref
 * inside a render body, where neither half could be checked.
 */
export function createPledgeAttemptKeyStore(mint: () => string = newPledgeAttemptKey) {
  let held: { identity: string; key: string } | null = null;
  return {
    resolve(identity: string): string {
      if (held?.identity !== identity) held = { identity, key: mint() };
      return held.key;
    },
    /** For assertions and for a reset when the flow starts over. */
    peek(): { identity: string; key: string } | null {
      return held;
    },
  };
}

/* ── The outcome ───────────────────────────────────────────────────── */

/**
 * What a commit attempt ended as, and the A → C seam.
 *
 * Richer than the `PledgeResult` the old summary rendered, which carried amounts,
 * ids, splits and an expiry and NO status — so it showed one emerald "confirmed"
 * panel over a pledge that was failed, revoked, expired, refunded, charging or
 * awaiting reaffirmation. `confirmed` here carries the whole contract, status and
 * conditional status included, so a summary can render what the pledge IS.
 *
 * `pending` is the state that used to be reported as failure. Past
 * `stripe.confirmSetup` the card is saved: the only honest outcomes are confirmed
 * and not-yet-confirmed, and offering the same submit button again invites a
 * second pledge for a card that already went through.
 */
export type CommitPledgeOutcome =
  | {
      kind: "confirmed";
      pledge: PledgeContract;
      status: PledgeStatus;
      conditionalStatus: ConditionalPledgeStatus;
      /** The card is saved. Always true here, and true for `pending` too. */
      cardSaved: true;
    }
  | { kind: "pending"; pledgeId: string; cardSaved: true; message: string }
  | { kind: "consent-refused"; cardSaved: false; message: string; code?: string }
  | { kind: "card-refused"; cardSaved: false; message: string; code?: string }
  | { kind: "failed"; cardSaved: false; message: string; code?: string };

/**
 * May the fan submit again?
 *
 * False once the card is saved, and that is the whole point: `confirmSetup`
 * succeeded, so a retry would be a second attempt against a stored card for a
 * pledge that is already recorded or about to be. The old flow offered "Confirm
 * pledge" again on a webhook timeout, which is exactly this mistake.
 */
export function isPledgeCommitRetryable(outcome: CommitPledgeOutcome): boolean {
  return !outcome.cardSaved;
}

/* ── The calls, injected ───────────────────────────────────────────── */

/** The P2 payload, declared so a dropped field is a compile error, not a 400. */
export interface PreparePledgePayload {
  total_amount_cents: number;
  split_now_percent: number;
  split_later_percent: number;
  /** The nominee, by profile slug. */
  nominee_slug?: string;
  /** The cause the fan picked. The route accepts only one of the nomination's own. */
  beneficiary_organization_id?: string;
  is_public: boolean;
  attempt_key: string;
}

export interface PledgeConfirmationOutcome {
  /**
   * `unverified` is the status READ having failed past a saved card, which is a
   * different fact from the pledge having failed (see `usePodcastPledge`'s
   * `PledgeOutcome`). It is given pending semantics below: retry suppressed.
   */
  kind: "confirmed" | "failed" | "pending" | "unverified";
  pledge?: PledgeContract | null;
  message?: string | null;
}

export interface CommitPledgeDeps {
  /** `usePodcastPledge.recordConsent`, which takes the intent so the echo is all a caller can send. */
  recordConsent: (
    intent: Pick<PreparedPledgeIntent, "pledge_id" | "consent_text">
  ) => Promise<boolean>;
  /** `stripe.confirmSetup({ elements, redirect: "if_required" })`, bound by the caller. */
  confirmSetup: () => Promise<{ error?: { message?: string; code?: string } | null }>;
  /** `usePodcastPledge.awaitPledgeOutcome`, which distinguishes a lagging webhook from a failure. */
  awaitOutcome: (pledgeId: string) => Promise<PledgeConfirmationOutcome>;
  /** The hook's error text, which carries the server's own sentence verbatim. */
  serverMessage?: () => string | null;
  /** Track B's `localPledge` writer (S7). Absent until that module lands. */
  recordLocalPledge?: (entry: LocalPledgeMirror) => void;
  /**
   * Where the events go: the browser's `captureEvent` by default. A caller whose calls are Server
   * Actions that capture what the server sees (the nominate flow) sets `serverCaptured`: the
   * events the server observed (prepared, refused at prepare or consent, committed, a failed
   * confirmation) are then left to it, and only the browser-only ones (a refused card, missing
   * terms, a consent call that never answered, a pending verdict) reach `track`.
   */
  track?: (event: string, props: Record<string, unknown>) => void;
  serverCaptured?: boolean;
}

type EventSink = Pick<CommitPledgeDeps, "track" | "serverCaptured">;

/** One event, unless the server already captured it (`serverCaptured`). */
function emit(deps: EventSink, seenByServer: boolean, event: string, props: Record<string, unknown>): void {
  if (seenByServer && deps.serverCaptured) return;
  (deps.track ?? captureEvent)(event, props);
}

function refused(deps: EventSink, seenByServer: boolean, context: PledgeEventContext, reason: string, code?: string | null): void {
  emit(deps, seenByServer, ANALYTICS_EVENTS.pledge.refused, { ...eventProps(context), reason, ...(code ? { error_code: code } : {}) });
}

/** Identity and context every event is stamped with. */
export interface PledgeEventContext {
  podcastId: string;
  /** Slug-first, matching the vote event's `nominee_slug` key (BLD-2242). */
  nomineeSlug: string | null;
  nomineeProfileId: string | null;
  xHandle?: string | null;
  amountCents: number;
  isPublic: boolean;
  /** Where the pledge was made from, so the page and the modal are tellable apart. */
  surface: string;
}

function eventProps(context: PledgeEventContext): Record<string, unknown> {
  return {
    podcast_id: context.podcastId,
    nominee_slug: context.nomineeSlug,
    ...(context.xHandle ? { x_handle: context.xHandle } : {}),
    amount_cents: context.amountCents,
    is_public: context.isPublic,
    surface: context.surface,
  };
}

/**
 * Announce a refusal. Its own helper because a refusal reaching the funnel is
 * the difference between "nobody pledges" and "everybody is being turned away",
 * and in a phase that ships with saving off the second is the truth.
 */
export function capturePledgeRefused(
  context: PledgeEventContext,
  reason: string,
  code?: string | null
): void {
  captureEvent(ANALYTICS_EVENTS.pledge.refused, {
    ...eventProps(context),
    reason,
    ...(code ? { error_code: code } : {}),
  });
}

/**
 * Step one: prepare the intent, so the payment form has a client secret.
 *
 * Separate from `commitPledge` because the two happen at different moments and
 * cannot be one call: `<Elements>` needs the client secret to mount at all, and
 * the consent, the card and the confirmation all happen after the fan has typed
 * one in. Keeping them in one module is what preserves the order — `commitPledge`
 * takes a PREPARED intent and so cannot run first.
 */
export async function preparePledgeAttempt(
  deps: Pick<CommitPledgeDeps, "serverMessage" | "track" | "serverCaptured"> & {
    preparePledgeIntent: (payload: PreparePledgePayload) => Promise<PreparedPledgeIntent | null>;
  },
  input: {
    context: PledgeEventContext;
    terms: PledgeAttemptTerms;
    attemptKey: string;
  }
): Promise<{ kind: "prepared"; intent: PreparedPledgeIntent } | { kind: "refused"; message: string | null }> {
  const payload: PreparePledgePayload = {
    total_amount_cents: input.terms.amountCents,
    // D1: every pledge is conditional in full. The server enforces the same pair,
    // so anything else is a 400 rather than a different product.
    split_now_percent: 0,
    split_later_percent: 100,
    ...(input.terms.nomineeIdentifier ? { nominee_slug: input.terms.nomineeIdentifier } : {}),
    ...(input.terms.organizationId ? { beneficiary_organization_id: input.terms.organizationId } : {}),
    is_public: input.terms.isPublic,
    attempt_key: input.attemptKey,
  };

  let intent: PreparedPledgeIntent | null = null;
  try {
    intent = await deps.preparePledgeIntent(payload);
  } catch {
    intent = null;
  }

  if (!intent) {
    const message = deps.serverMessage?.() ?? null;
    /*
     * The kill-switch lands here. `pledge_saving_enabled` is false, so this is
     * the MOST LIKELY outcome for the whole of P5, and the server's own sentence
     * is what the fan should read — never a generic, and never a silent dead
     * form.
     */
    refused(deps, true, input.context, "prepare", null);
    return { kind: "refused", message };
  }

  emit(deps, true, ANALYTICS_EVENTS.pledge.prepared, eventProps(input.context));
  return { kind: "prepared", intent };
}

/**
 * Step two: affirm, save the card, and wait for the pledge to be recorded.
 *
 * THE ORDER IS THE CONTRACT and it is enforced here rather than trusted:
 * consent is recorded BEFORE the card is touched, so a fan whose card fails has
 * still affirmed nothing they were not shown, and a fan whose consent fails
 * never reaches Stripe.
 */
export async function commitPledge(
  deps: CommitPledgeDeps,
  input: {
    intent: PreparedPledgeIntent;
    context: PledgeEventContext;
  }
): Promise<CommitPledgeOutcome> {
  const { intent, context } = input;

  /*
   * No consent text means no terms panel rendered (the flow does not compose a
   * substitute), so there is nothing the fan can have read. Submitting anyway
   * would record an affirmation of a sentence nobody was shown.
   */
  if (!intent.consent_text) {
    refused(deps, false, context, "consent-missing", "consent_text_missing");
    return {
      kind: "consent-refused",
      cardSaved: false,
      message:
        "We could not load the terms for this pledge. Nothing was saved. Please try again in a moment.",
      code: "consent_text_missing",
    };
  }

  /*
   * EVERY INJECTED CALL IS WRAPPED FROM HERE DOWN, and the reason is a real stall.
   *
   * The three deps are async functions supplied by a component. A REJECTION from any
   * of them used to propagate straight out of `commitPledge`, so the caller's
   * `await commitPledge(...)` rejected and `usePledgeCommit.submit` — which sets
   * `submitting` before the call and only leaves it on a RETURNED outcome — never ran
   * another `setStatus`. The button latched on "Confirming your pledge" forever, and
   * `canSubmit` (status === "ready") stayed false, so the fan could not even retry.
   * That is not a hypothetical: `stripe.confirmSetup` REJECTS rather than resolving
   * `{ error }` for integration-level failures — a stale `elements` whose <Elements>
   * was remounted mid-flow (the prepare effect re-running on a beneficiary change is
   * exactly such a remount), a clientSecret/Elements mismatch, a detached PaymentElement.
   * Stripe never receives a usable confirmation in that case, so the SetupIntent stays
   * `requires_payment_method` with NO `last_setup_error` — indistinguishable, from the
   * row alone, from a fan who simply walked away.
   *
   * A THROWN CALL IS AN OUTCOME, NOT AN ABSENCE OF ONE. Each is mapped to the kind that
   * states what we know about the CARD, because `cardSaved` is what governs retry:
   * everything before `confirmSetup` resolves is `cardSaved: false` and retryable;
   * everything after it is `cardSaved: true` and retry-suppressed.
   */
  let consentRecorded: boolean;
  try {
    consentRecorded = await deps.recordConsent({
      pledge_id: intent.pledge_id,
      consent_text: intent.consent_text,
    });
  } catch {
    // The card has not been touched, so this is the same fact as a refused consent.
    refused(deps, false, context, "consent", "consent_request_threw");
    return {
      kind: "consent-refused",
      cardSaved: false,
      message:
        deps.serverMessage?.() ??
        "We could not save your confirmation. Nothing was charged. Please try again.",
      code: "consent_request_threw",
    };
  }

  if (!consentRecorded) {
    /*
     * The hook stored the server's sentence, which is the actionable one (the
     * consent-mismatch "Those terms do not match your pledge any more" is the
     * case that matters). Only the FACT is decided here so nothing overwrites it.
     */
    refused(deps, true, context, "consent", null);
    return {
      kind: "consent-refused",
      cardSaved: false,
      message: deps.serverMessage?.() ?? "We could not save your confirmation. Please try again.",
    };
  }

  // Always a SetupIntent: a conditional pledge saves the card and captures
  // nothing, so there is no PaymentIntent left to confirm.
  let confirmResult: { error?: { message?: string; code?: string } | null };
  try {
    confirmResult = await deps.confirmSetup();
  } catch (error) {
    /*
     * Stripe threw instead of reporting. The card was NOT saved — an integration
     * error means the confirmation never reached Stripe as a usable request — so this
     * is a `card-refused`, which `isPledgeCommitRetryable` keeps retryable. Re-preparing
     * is what a retry does, and a fresh <Elements> is exactly what a stranded one needs.
     */
    const message = error instanceof Error ? error.message : null;
    refused(deps, false, context, "card", "confirm_setup_threw");
    return {
      kind: "card-refused",
      cardSaved: false,
      message:
        message ??
        "We could not reach the payment form. Nothing was charged. Please try again.",
      code: "confirm_setup_threw",
    };
  }
  if (confirmResult.error) {
    refused(deps, false, context, "card", confirmResult.error.code ?? null);
    return {
      kind: "card-refused",
      cardSaved: false,
      message: confirmResult.error.message ?? "Your card could not be saved.",
      code: confirmResult.error.code,
    };
  }

  /*
   * PAST THIS LINE THE CARD IS SAVED. Every outcome below reports `cardSaved`,
   * which is what stops the takeover offering the submit button again — the
   * defect this replaces reported a webhook lag as a failed pledge and invited a
   * re-submission.
   */
  let outcome: PledgeConfirmationOutcome;
  try {
    outcome = await deps.awaitOutcome(intent.pledge_id);
  } catch {
    /*
     * The poll itself threw (it already catches its own HTTP failures, so this is a
     * programming or transport fault above them). Past `confirmSetup` the card may
     * well be saved, so this takes `unverified` semantics — retry suppressed, and the
     * fan is pointed at their pledges page rather than invited to pledge again.
     */
    outcome = {
      kind: "unverified",
      message:
        "Your card went through. We could not check whether the pledge finished recording, " +
        "so please open your pledges page in a moment rather than pledging again.",
    };
  }

  if (outcome.kind === "confirmed" && outcome.pledge) {
    const pledge = outcome.pledge;
    emit(deps, true, ANALYTICS_EVENTS.pledge.committed, {
      ...eventProps(context),
      pledge_id: pledge.id,
      fee_cents: pledge.fee_cents,
      earmark_cents: pledge.earmark_cents,
      conditional_status: pledge.conditional_status,
    });
    /*
     * The local mirror, written HERE for the reason the boost original proves:
     * `localBoost`'s reader cannot construct the id-keyed entry its newest writer
     * makes, so a boost made through the engage chip-in is invisible to two
     * surfaces. One writer at the chokepoint cannot drift from itself.
     *
     * PROFILE-ID-KEYED OR NOT AT ALL (S7). Without a nominee id the only key
     * available is the podcast, and a show-keyed entry would make one nomination's
     * pledge appear on every nomination for that show — the mirror is a per-pledge
     * claim, so a key it cannot express is a refusal, not a fallback. The pledge
     * itself is unaffected: it is already confirmed server-side, and the dashboard
     * reads it from there.
     */
    const mirrorProfileId = pledge.nominee_profile_id ?? context.nomineeProfileId;
    if (mirrorProfileId) {
      deps.recordLocalPledge?.({
        podcastId: context.podcastId,
        nomineeProfileId: mirrorProfileId,
        pledgeId: pledge.id,
        amountCents: pledge.total_amount_cents,
      });
    }
    return {
      kind: "confirmed",
      pledge,
      status: pledge.status,
      conditionalStatus: pledge.conditional_status,
      cardSaved: true,
    };
  }

  /*
   * A reported failure past this point is the webhook telling us the setup did
   * NOT complete (`setup_intent.setup_failed`), which happens asynchronously and
   * so can follow a `confirmSetup` that returned no error. So this is the one
   * post-Stripe outcome that stays retryable: the card is not usable, and another
   * go is the right affordance rather than a dead end. It says nothing about the
   * card being saved, because we do not know that it was.
   *
   * It is the one, now that `unverified` exists. An earlier version of this comment
   * claimed the webhook was the only producer of `failed`, and that was wrong: the
   * status read's own catch branch produced it too, which made a 500 on a read
   * retryable and re-armed Confirm against a card that may already be saved. That
   * branch reports `unverified` and lands below.
   */
  if (outcome.kind === "failed") {
    emit(deps, true, ANALYTICS_EVENTS.pledge.refused, {
      ...eventProps(context),
      reason: "confirmation",
      pledge_id: intent.pledge_id,
    });
    return {
      kind: "failed",
      cardSaved: false,
      message: outcome.message ?? "Your pledge could not be recorded. Nothing was charged.",
    };
  }

  /*
   * `pending` and `unverified` both land here, and both suppress retry. They differ
   * only in what the fan is told: pending knows the card is saved and the webhook is
   * late, unverified knows the card went through and could not check the rest. The
   * event carries which, so a spike in reads that never resolved is visible rather
   * than hidden inside the ordinary webhook-lag number.
   */
  emit(deps, false, ANALYTICS_EVENTS.pledge.pending, {
    ...eventProps(context),
    pledge_id: intent.pledge_id,
    verified: outcome.kind !== "unverified",
  });
  return {
    kind: "pending",
    pledgeId: intent.pledge_id,
    cardSaved: true,
    message:
      outcome.message ??
      "Your card is saved. We are still recording the pledge, and nothing further is needed from you.",
  };
}

/* ── The one-screen press (2026-10-07, D6) ────────────────────────── */

/**
 * The confirm call when the intent does not exist yet: the caller binds
 * `stripe.confirmSetup({ elements, clientSecret, redirect: "if_required" })` and
 * this module supplies the secret it just received.
 */
export type ConfirmWithSecret = (
  clientSecret: string
) => Promise<{ error?: { message?: string; code?: string } | null }>;

export type PrepareAndCommitOutcome = CommitPledgeOutcome | { kind: "refused"; message: string | null };

/**
 * Prepare and commit in one press, for the one-screen takeover.
 *
 * The card form now mounts in Stripe's deferred-intent mode, before any pledge
 * exists, so there is no longer a "pay" screen whose mount prepares the draft.
 * The press runs `preparePledgeAttempt` and then `commitPledge` against the
 * intent it returned. Both stay the only way in: this adds no step and no event
 * of its own, it only removes the screen that sat between them. The order is
 * still prepare, consent, card, verdict, and a refusal at any step stops the
 * rest, which the tests pin call by call.
 */
export async function prepareAndCommitPledge(
  deps: Omit<CommitPledgeDeps, "confirmSetup"> & {
    preparePledgeIntent: (payload: PreparePledgePayload) => Promise<PreparedPledgeIntent | null>;
    confirmWithSecret: ConfirmWithSecret;
  },
  input: { context: PledgeEventContext; terms: PledgeAttemptTerms; attemptKey: string }
): Promise<PrepareAndCommitOutcome> {
  const prepared = await preparePledgeAttempt(deps, input);
  if (prepared.kind === "refused") return prepared;
  const { intent } = prepared;
  return commitPledge(
    { ...deps, confirmSetup: () => deps.confirmWithSecret(intent.client_secret) },
    { intent, context: input.context }
  );
}
