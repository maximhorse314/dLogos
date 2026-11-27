describe("config google fields", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
  });

  it("exposes the google service-account key and shared drive id from env", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: "abc", GOOGLE_SHARED_DRIVE_ID: "0AX" };
    jest.resetModules();
    const { config } = require("../config");
    expect(config.googleServiceAccountKey).toBe("abc");
    expect(config.googleSharedDriveId).toBe("0AX");
  });

  it("defaults them to null when unset", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    delete process.env.GOOGLE_SHARED_DRIVE_ID;
    jest.resetModules();
    const { config } = require("../config");
    expect(config.googleServiceAccountKey).toBeNull();
    expect(config.googleSharedDriveId).toBeNull();
  });
});
