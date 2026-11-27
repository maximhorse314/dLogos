import { isOutOfCreditsError } from "../services/structured/creditErrors";

describe("isOutOfCreditsError", () => {
  it.each([
    "Insufficient credits to complete this request",
    "402 insufficient_quota: You exceeded your current quota",
    "Your credit balance is too low to access the API",
    "Billing hard limit has been reached",
    "Payment required",
  ])("classifies provider billing/credit errors: %s", (msg) => {
    expect(isOutOfCreditsError(new Error(msg))).toBe(true);
  });

  it("classifies by HTTP 402 status field", () => {
    expect(isOutOfCreditsError({ status: 402, message: "nope" })).toBe(true);
  });

  it("does NOT classify ordinary failures (validation, timeout, 500)", () => {
    expect(isOutOfCreditsError(new Error("JSON parse error"))).toBe(false);
    expect(isOutOfCreditsError(new Error("ETIMEDOUT"))).toBe(false);
    expect(isOutOfCreditsError({ status: 500, message: "server error" })).toBe(false);
    expect(isOutOfCreditsError(undefined)).toBe(false);
  });
});
