import { sendSlack } from "@/lib/slack";

const ORIGINAL_ENV = process.env;
const ORIGINAL_FETCH = global.fetch;

describe("sendSlack", () => {
  let consoleErrorSpy: jest.SpyInstance;
  let consoleWarnSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
    global.fetch = ORIGINAL_FETCH;
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it("posts to chat.postMessage with bot-token auth and the payload", async () => {
    process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await sendSlack({
      channel: "#general",
      text: "fallback",
      blocks: [{ type: "divider" }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://slack.com/api/chat.postMessage");
    expect(init.method).toBe("POST");
    expect(init.headers["Authorization"]).toBe("Bearer xoxb-test-token");
    expect(init.headers["Content-Type"]).toBe(
      "application/json; charset=utf-8"
    );
    expect(JSON.parse(init.body)).toEqual({
      channel: "#general",
      text: "fallback",
      blocks: [{ type: "divider" }],
    });
  });

  it("no-ops with a warning when SLACK_BOT_TOKEN is unset", async () => {
    delete process.env.SLACK_BOT_TOKEN;
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await sendSlack({ channel: "#general", text: "fallback" });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining("SLACK_BOT_TOKEN not set")
    );
  });

  it("logs and swallows when Slack returns ok:false", async () => {
    process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, error: "channel_not_found" }),
    }) as unknown as typeof fetch;

    await expect(
      sendSlack({ channel: "#nope", text: "fallback" })
    ).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("channel_not_found")
    );
  });

  it("logs and swallows on network failure", async () => {
    process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("network down")) as unknown as typeof fetch;

    await expect(
      sendSlack({ channel: "#general", text: "fallback" })
    ).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("network down")
    );
  });
});
