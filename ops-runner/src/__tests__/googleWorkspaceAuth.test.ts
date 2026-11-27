import { parseServiceAccountKey } from "../services/googleWorkspace/auth";

const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
const VALID = {
  type: "service_account",
  client_email: "svc@project.iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
};

describe("parseServiceAccountKey", () => {
  it("decodes a base64 JSON service-account key", () => {
    const parsed = parseServiceAccountKey(b64(VALID));
    expect(parsed.client_email).toBe(VALID.client_email);
    expect(parsed.private_key).toBe(VALID.private_key);
  });

  it("throws on payloads that are not valid JSON", () => {
    const bad = Buffer.from("not json at all", "utf8").toString("base64");
    expect(() => parseServiceAccountKey(bad)).toThrow(/valid base64-encoded JSON/);
  });

  it("throws when client_email / private_key are missing", () => {
    expect(() => parseServiceAccountKey(b64({ type: "service_account" }))).toThrow(/missing client_email\/private_key/);
  });
});

describe("isGoogleConfigured / getGoogleAuth", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
  });

  it("isGoogleConfigured is false when env is missing", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    delete process.env.GOOGLE_SHARED_DRIVE_ID;
    jest.resetModules();
    const { isGoogleConfigured } = require("../services/googleWorkspace");
    expect(isGoogleConfigured()).toBe(false);
  });

  it("isGoogleConfigured is true when both env vars are set", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: b64(VALID), GOOGLE_SHARED_DRIVE_ID: "0ASHARED" };
    jest.resetModules();
    const { isGoogleConfigured } = require("../services/googleWorkspace");
    expect(isGoogleConfigured()).toBe(true);
  });

  it("getGoogleAuth throws a clear error when the key env is unset", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    jest.resetModules();
    const { getGoogleAuth } = require("../services/googleWorkspace");
    expect(() => getGoogleAuth()).toThrow(/GOOGLE_SERVICE_ACCOUNT_KEY/);
  });

  it("getGoogleAuth builds and memoizes a GoogleAuth when configured", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: b64(VALID), GOOGLE_SHARED_DRIVE_ID: "0ASHARED" };
    jest.resetModules();
    const { getGoogleAuth } = require("../services/googleWorkspace");
    const a = getGoogleAuth();
    const b = getGoogleAuth();
    expect(a).toBeDefined();
    expect(a).toBe(b); // memoized singleton
  });
});
