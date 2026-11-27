/** @jest-environment node */
import { CLAIM_REFUSAL_SENTENCES, PLEDGE_ERRORS, revocationUnavailableMessage } from "@/lib/errors/pledging";
import { ERRORS } from "@/lib/errors/registry";
import { PLEDGE_MAX_AMOUNT_CENTS, PLEDGE_MIN_AMOUNT_CENTS } from "@/lib/pledging/shared";
import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import { PLEDGE_REACTIVATION_WINDOW_DAYS } from "@/lib/pledging/renewal";

/**
 * The pledging block of the error registry is import-free (the registry loads everywhere), so its
 * sentences RESTATE a few constants. These assertions are what keeps them from drifting.
 */
const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;
const messages = Object.values(PLEDGE_ERRORS).map((e) => e.message);

describe("the pledging error block", () => {
  it("is spread into the registry, code for code", () => {
    for (const [code, entry] of Object.entries(PLEDGE_ERRORS)) expect(ERRORS[code as keyof typeof ERRORS]).toEqual(entry);
  });

  it("states the amount bounds the schema enforces", () => {
    expect(PLEDGE_ERRORS.pledge_amount_out_of_range.message).toContain(`${dollars(PLEDGE_MIN_AMOUNT_CENTS)} to ${dollars(PLEDGE_MAX_AMOUNT_CENTS)}`);
  });

  it("states the reactivation window the rule enforces", () => {
    expect(PLEDGE_ERRORS.reactivation_window_closed.message).toContain(`${PLEDGE_REACTIVATION_WINDOW_DAYS} days`);
  });

  it("names the one contact address wherever it names one", () => {
    const named = messages.filter((m) => m.includes("@"));
    expect(named.length).toBeGreaterThan(0);
    for (const message of named) expect(message).toContain(PLEDGE_CONTACT_EMAIL);
  });

  it("keeps the copy register: no em dashes, no exclamation marks, every sentence ends", () => {
    for (const message of [...messages, ...Object.values(CLAIM_REFUSAL_SENTENCES)]) {
      expect(message.includes("—")).toBe(false);
      expect(message).not.toMatch(/!/);
      expect(message).toMatch(/[.]$/);
    }
  });

  it("answers a 5xx only for a half-done write, never for a refusal the fan can act on", () => {
    const server = Object.entries(PLEDGE_ERRORS).filter(([, e]) => e.status >= 500).map(([code]) => code);
    expect(server.sort()).toEqual(
      [
        "consent_pointer_not_updated",
        "intent_missing_client_secret",
        "pledge_charging_disabled",
        "pledge_saving_disabled",
        "reactivation_not_written",
        "reaffirmation_flag_not_cleared",
        "renewal_window_not_written",
        "retry_intent_created_pledge_state_write_failed",
        "boost_not_configured",
      ].sort(),
    );
  });

  it("words an unavailable revocation by the pledge's state, and says nothing was charged only where true", () => {
    expect(revocationUnavailableMessage("charged")).not.toMatch(/nothing was charged/i);
    expect(revocationUnavailableMessage("refunded")).not.toMatch(/nothing was charged/i);
    expect(revocationUnavailableMessage("canceled")).toMatch(/nothing was charged/i);
    expect(revocationUnavailableMessage("anything else")).toBe(PLEDGE_ERRORS.revocation_not_available.message);
  });
});
