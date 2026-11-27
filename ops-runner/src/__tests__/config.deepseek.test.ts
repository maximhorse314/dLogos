describe("config deepseek fields", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
  });

  it("reads the api key and base-url override from env", () => {
    process.env = {
      ...OLD_ENV,
      DEEPSEEK_API_KEY: "ds-key",
      DEEPSEEK_BASE_URL: "https://proxy.internal/deepseek",
    };
    jest.resetModules();
    const { config } = require("../config");
    expect(config.deepseekApiKey).toBe("ds-key");
    expect(config.deepseekBaseUrl).toBe("https://proxy.internal/deepseek");
  });

  // No /v1 suffix: the OpenAI SDK appends the path itself. Unlike GROK_BASE_URL,
  // which does carry /v1 because x.ai serves the Responses API there too.
  it("defaults the base URL to the public DeepSeek host with no /v1 suffix", () => {
    process.env = { ...OLD_ENV };
    delete process.env.DEEPSEEK_BASE_URL;
    jest.resetModules();
    const { config } = require("../config");
    expect(config.deepseekBaseUrl).toBe("https://api.deepseek.com");
  });

  it("leaves the api key null when unset, so the provider stays unregistered", () => {
    process.env = { ...OLD_ENV };
    delete process.env.DEEPSEEK_API_KEY;
    jest.resetModules();
    const { config } = require("../config");
    expect(config.deepseekApiKey).toBeNull();
  });
});
