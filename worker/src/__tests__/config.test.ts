describe("config", () => {
  const REQUIRED_VARS = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  };

  beforeEach(() => {
    // Clear all relevant env vars before each test
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.GROK_API_KEY;
    delete process.env.POLL_INTERVAL_MS;
    delete process.env.MAX_JOB_ATTEMPTS;
    jest.resetModules();
  });

  it("throws when SUPABASE_URL is missing", () => {
    expect(() => {
      jest.isolateModules(() => {
        require("../config");
      });
    }).toThrow("Missing required env var: SUPABASE_URL");
  });

  it("throws when SUPABASE_SERVICE_ROLE_KEY is missing", () => {
    process.env.SUPABASE_URL = REQUIRED_VARS.SUPABASE_URL;
    expect(() => {
      jest.isolateModules(() => {
        require("../config");
      });
    }).toThrow("Missing required env var: SUPABASE_SERVICE_ROLE_KEY");
  });

  it("defaults LLM keys to null when neither is set (enforced at call time)", () => {
    Object.assign(process.env, REQUIRED_VARS);
    let cfg: typeof import("../config").config | undefined;
    jest.isolateModules(() => {
      cfg = require("../config").config;
    });
    expect(cfg!.deepseekApiKey).toBeNull();
    expect(cfg!.grokApiKey).toBeNull();
  });

  it("reads DEEPSEEK_API_KEY and GROK_API_KEY when present", () => {
    Object.assign(process.env, REQUIRED_VARS);
    process.env.DEEPSEEK_API_KEY = "ds-key";
    process.env.GROK_API_KEY = "grok-key";
    let cfg: typeof import("../config").config | undefined;
    jest.isolateModules(() => {
      cfg = require("../config").config;
    });
    expect(cfg!.deepseekApiKey).toBe("ds-key");
    expect(cfg!.grokApiKey).toBe("grok-key");
  });

  it("parses defaults when all required vars are set", () => {
    Object.assign(process.env, REQUIRED_VARS);
    let cfg: typeof import("../config").config | undefined;
    jest.isolateModules(() => {
      cfg = require("../config").config;
    });
    expect(cfg!.pollIntervalMs).toBe(5000);
    expect(cfg!.maxAttempts).toBe(3);
    expect(cfg!.supabaseUrl).toBe(REQUIRED_VARS.SUPABASE_URL);
  });

  it("reads POLL_INTERVAL_MS override", () => {
    Object.assign(process.env, REQUIRED_VARS);
    process.env.POLL_INTERVAL_MS = "10000";
    let cfg: typeof import("../config").config | undefined;
    jest.isolateModules(() => {
      cfg = require("../config").config;
    });
    expect(cfg!.pollIntervalMs).toBe(10000);
  });
});
