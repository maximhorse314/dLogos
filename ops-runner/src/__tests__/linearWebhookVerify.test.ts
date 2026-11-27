jest.mock("../config", () => ({ config: { linearWebhookSecret: null as string | null } }));
const parseData = jest.fn();
jest.mock("@linear/sdk/webhooks", () => ({
  LinearWebhookClient: jest.fn().mockImplementation((secret: string) => ({ secret, parseData })),
}));

import { config } from "../config";
import { LinearWebhookClient } from "@linear/sdk/webhooks";
import { isLinearWebhookConfigured, parseLinearWebhookPayload } from "../services/linear/webhookVerify";

describe("isLinearWebhookConfigured", () => {
  it("is false when linearWebhookSecret is unset", () => {
    config.linearWebhookSecret = null;
    expect(isLinearWebhookConfigured()).toBe(false);
  });

  it("is true when set", () => {
    config.linearWebhookSecret = "whsec_x";
    expect(isLinearWebhookConfigured()).toBe(true);
  });
});

describe("parseLinearWebhookPayload", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("throws a clear error when unconfigured, without constructing a client", () => {
    config.linearWebhookSecret = null;
    expect(() => parseLinearWebhookPayload(Buffer.from("{}"), "sig")).toThrow(/Linear webhook not configured/);
    expect(LinearWebhookClient).not.toHaveBeenCalled();
  });

  it("constructs LinearWebhookClient with the configured secret and delegates to parseData", () => {
    config.linearWebhookSecret = "whsec_x";
    parseData.mockReturnValue({ type: "Issue", action: "update", data: { id: "i1" } });

    const out = parseLinearWebhookPayload(Buffer.from('{"type":"Issue"}'), "sig123", "ts123");

    expect(LinearWebhookClient).toHaveBeenCalledWith("whsec_x");
    expect(parseData).toHaveBeenCalledWith(Buffer.from('{"type":"Issue"}'), "sig123", "ts123");
    expect(out).toEqual({ type: "Issue", action: "update", data: { id: "i1" } });
  });

  it("propagates parseData's throw on an invalid signature", () => {
    config.linearWebhookSecret = "whsec_x";
    parseData.mockImplementation(() => {
      throw new Error("invalid signature");
    });
    expect(() => parseLinearWebhookPayload(Buffer.from("{}"), "bad-sig")).toThrow("invalid signature");
  });
});
