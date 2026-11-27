describe("config", () => {
  const KEYS = ["RUN_MODE", "PORT", "WORKER_API_KEY", "QUEUE_CONCURRENCY"];

  beforeEach(() => {
    jest.resetModules();
    for (const k of KEYS) delete process.env[k];
  });

  it("provides defaults when env is unset", () => {
    let config: any;
    jest.isolateModules(() => { config = require("../config").config; });
    expect(config.runMode).toBe("http");
    expect(config.port).toBe(8080);
    expect(config.queueConcurrency).toBe(2);
    expect(config.workerApiKey).toBeNull();
  });

  it("reads env overrides", () => {
    process.env.PORT = "9000";
    process.env.WORKER_API_KEY = "secret";
    process.env.QUEUE_CONCURRENCY = "5";
    let config: any;
    jest.isolateModules(() => { config = require("../config").config; });
    expect(config.port).toBe(9000);
    expect(config.workerApiKey).toBe("secret");
    expect(config.queueConcurrency).toBe(5);
  });
});
