import { prepareAndCommitPledge } from "../commitPledge";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

/**
 * THE ONE-SCREEN PLEDGE (2026-10-07 round, D6). The card form is on screen before any pledge
 * exists (Stripe's deferred-intent mode), so the press does everything in order: prepare the
 * draft and its SetupIntent, record the consent the server composed, confirm the card against
 * the intent just created, then wait for the webhook's verdict. Each failure stops every step
 * after it, and nothing past a refusal can save a card.
 */
const intent = {
  pledge_id: "pledge-1",
  client_secret: "seti_123_secret_abc",
  consent_text: "You pledge $25.00 toward this episode.",
  expires_at: "2026-12-31T00:00:00.000Z",
} as unknown as PreparedPledgeIntent;

const context = {
  podcastId: "pod-1",
  nomineeSlug: "michael-saylor",
  nomineeProfileId: "nom-1",
  xHandle: "@saylor",
  amountCents: 2_500,
  isPublic: true,
  surface: "nominate_page",
};
const terms = {
  podcastId: "pod-1",
  amountCents: 2_500,
  organizationId: "org-1",
  beneficiaryAssignmentId: "assign-1",
  isPublic: true,
  nomineeIdentifier: "michael-saylor",
};

function deps(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const d = {
    preparePledgeIntent: jest.fn(async () => {
      calls.push("prepare");
      return intent;
    }),
    recordConsent: jest.fn(async () => {
      calls.push("consent");
      return true;
    }),
    confirmWithSecret: jest.fn(async (secret: string) => {
      calls.push(`confirm:${secret}`);
      return { error: null };
    }),
    awaitOutcome: jest.fn(async () => {
      calls.push("await");
      return { kind: "confirmed" as const, pledge: { id: "pledge-1", status: "confirmed", conditional_status: "active" } as unknown as PledgeContract };
    }),
    serverMessage: () => null,
    ...over,
  };
  return { d, calls };
}

it("prepares, records consent, confirms with the new intent's secret, then waits", async () => {
  const { d, calls } = deps();
  const out = await prepareAndCommitPledge(d, { context, terms, attemptKey: "key-1" });
  expect(calls).toEqual(["prepare", "consent", "confirm:seti_123_secret_abc", "await"]);
  expect(out.kind).toBe("confirmed");
  expect(d.preparePledgeIntent).toHaveBeenCalledWith(expect.objectContaining({ total_amount_cents: 2_500, attempt_key: "key-1" }));
});

it("stops at a refused prepare: no consent, no card", async () => {
  const { d, calls } = deps({ preparePledgeIntent: jest.fn(async () => null), serverMessage: () => "Pledging is paused right now." });
  const out = await prepareAndCommitPledge(d, { context, terms, attemptKey: "key-1" });
  expect(out).toEqual({ kind: "refused", message: "Pledging is paused right now." });
  expect(calls).toEqual([]);
});

it("stops at a refused consent: the card is never confirmed", async () => {
  const { d, calls } = deps({ recordConsent: jest.fn(async () => false) });
  const out = await prepareAndCommitPledge(d, { context, terms, attemptKey: "key-1" });
  expect(out.kind).toBe("consent-refused");
  expect(calls).toEqual(["prepare"]);
  expect(d.confirmWithSecret).not.toHaveBeenCalled();
});

it("reports a declined card and never waits for a verdict", async () => {
  const { d, calls } = deps({
    confirmWithSecret: jest.fn(async () => ({ error: { message: "Your card was declined.", code: "card_declined" } })),
  });
  const out = await prepareAndCommitPledge(d, { context, terms, attemptKey: "key-1" });
  expect(out.kind).toBe("card-refused");
  expect(calls).toEqual(["prepare", "consent"]);
});
