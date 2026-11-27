import { isDefinitiveStripeDecline } from "@/services/pledges/attempts";

// The reservation's data cases run on real rows in services/__tests__/pglite/pledgeLedger.pglite.ts.

/**
 * Only a definitive refusal proves the money did not move. Everything else leaves the
 * outcome open, and calling it a decline would invent a fact.
 */
describe("isDefinitiveStripeDecline", () => {
  it.each([
    ["a card error", { type: "StripeCardError" }],
    ["a card error under raw", { raw: { type: "StripeCardError" } }],
    ["an explicit decline code", { decline_code: "insufficient_funds" }],
    ["a decline code under raw", { raw: { decline_code: "do_not_honor" } }],
    ["the card_declined code", { code: "card_declined" }],
  ])("treats %s as definitive", (_label, error) => {
    expect(isDefinitiveStripeDecline(error)).toBe(true);
  });

  it.each([
    ["a timeout", { type: "StripeConnectionError" }],
    ["an API error", { type: "StripeAPIError" }],
    ["a rate-limit error", { type: "StripeRateLimitError" }],
    ["an idempotency error", { type: "StripeIdempotencyError" }],
    ["a bare Error", new Error("socket hang up")],
    ["an empty decline code", { decline_code: "" }],
    ["null", null],
    ["a string", "boom"],
  ])("treats %s as INDETERMINATE", (_label, error) => {
    expect(isDefinitiveStripeDecline(error)).toBe(false);
  });
});
