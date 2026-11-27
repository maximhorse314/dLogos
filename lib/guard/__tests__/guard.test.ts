/** @jest-environment node */
let requestHeaders = new Headers();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders }));
const FAN = { profile_id: "p1", email: "fan@example.com", x_handle: null };
jest.mock("@/utils/serverIdentity", () => ({
  readServerIdentity: (req: { headers: { cookie?: string } }) => (req.headers.cookie?.includes("identity=ok") ? FAN : null),
}));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => "service-client" }));
const resolveActor = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/admin/actor", () => ({ resolveActor: (...a: unknown[]) => resolveActor(...a) }));
const podcastRole = jest.fn();
jest.mock("@/lib/guard/roles", () => ({ podcastRole: (...a: unknown[]) => podcastRole(...a) }));
const resolvePledgeBacker = jest.fn();
jest.mock("@/services/pledges/backer", () => ({ resolvePledgeBacker: (...a: unknown[]) => resolvePledgeBacker(...a) }));

import { z } from "zod";
import { guard, guardRequest, preflight, routeHeaders } from "@/lib/guard";

const TOKEN = "t".repeat(40);
const Input = z.object({ name: z.string().min(1) });
let ipSeq = 0;
/** A fresh client IP per call site, so the shared rate-limit store never carries over. */
const freshIp = () => `10.0.0.${++ipSeq}`;

beforeEach(() => {
  jest.clearAllMocks();
  requestHeaders = new Headers({ "x-forwarded-for": freshIp() });
});

describe("guard (Server Actions)", () => {
  it("parses the input and reads the viewer and ip; nothing privileged by default", async () => {
    requestHeaders.set("cookie", "identity=ok");
    const g = await guard({ name: "Ada", extra: 1 }, { schema: Input });
    expect(g).toEqual({ input: { name: "Ada" }, viewer: FAN, isAdmin: false, admin: null, fanId: null, role: null, ip: requestHeaders.get("x-forwarded-for") });
  });

  it("a schema failure is invalid_input with the field errors as details", async () => {
    const e = await guard({ name: "" }, { schema: Input }).catch((x: unknown) => x);
    expect(e).toMatchObject({ code: "invalid_input", details: { fieldErrors: { name: expect.any(Array) } } });
    expect((e as { userMessage?: string }).userMessage).toBeUndefined();
  });

  it("words a refusal the surface's own way, keeping the registry code", async () => {
    await expect(guard({}, { schema: Input, messages: { invalid_input: "Add your name." } })).rejects.toMatchObject({ code: "invalid_input", userMessage: "Add your name." });
  });

  it("rate limits on <ip>:<key> before anything else", async () => {
    const config = { schema: Input, limit: { key: "/api/v2/things", max: 2 } };
    await guard({ name: "a" }, config);
    await guard({ name: "" }, config).catch(() => undefined); // a refused input still counts
    await expect(guard({ name: "b" }, config)).rejects.toMatchObject({ code: "rate_limited" });
    requestHeaders = new Headers({ "x-forwarded-for": freshIp() });
    await expect(guard({ name: "c" }, config)).resolves.toBeTruthy();
  });

  it("limits per signed-in viewer with by: viewer (any IP), and per IP when signed out", async () => {
    const config = { schema: Input, limit: { key: "/uploads", max: 1, windowMs: 86_400_000, by: "viewer" as const } };
    requestHeaders.set("cookie", "identity=ok");
    await guard({ name: "a" }, config);
    requestHeaders = new Headers({ "x-forwarded-for": freshIp(), cookie: "identity=ok" });
    await expect(guard({ name: "a" }, config)).rejects.toMatchObject({ code: "rate_limited", details: { by: "viewer" } });
    requestHeaders = new Headers({ "x-forwarded-for": freshIp() });
    await expect(guard({ name: "a" }, config)).resolves.toBeTruthy();
    await expect(guard({ name: "a" }, config)).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("auth viewer: the identity cookie, or sign_in", async () => {
    await expect(guard({ name: "a" }, { schema: Input, auth: "viewer" })).rejects.toMatchObject({ code: "sign_in" });
    requestHeaders.set("cookie", "identity=ok");
    await expect(guard({ name: "a" }, { schema: Input, auth: "viewer" })).resolves.toMatchObject({ viewer: FAN });
  });

  it("auth comes before the schema: a signed-out bad input is sign_in", async () => {
    await expect(guard({}, { schema: Input, auth: "viewer" })).rejects.toMatchObject({ code: "sign_in" });
  });

  it("auth admin: the access token and a dLogos address, never the cookie", async () => {
    requestHeaders.set("cookie", "identity=ok");
    await expect(guard({ name: "a" }, { schema: Input, auth: "admin" })).rejects.toMatchObject({ code: "sign_in" });
    expect(resolveActor).not.toHaveBeenCalled();
    resolveActor.mockResolvedValueOnce(null);
    await expect(guard({ name: "a" }, { schema: Input, auth: "admin", token: TOKEN })).rejects.toMatchObject({ code: "sign_in" });
    resolveActor.mockResolvedValueOnce({ email: "someone@gmail.com", userId: "u" });
    await expect(guard({ name: "a" }, { schema: Input, auth: "admin", token: TOKEN })).rejects.toMatchObject({ code: "forbidden" });
    resolveActor.mockResolvedValueOnce({ email: "ops@dlogos.xyz", userId: "u2" });
    await expect(guard({ name: "a" }, { schema: Input, auth: "admin", token: TOKEN })).resolves.toMatchObject({ isAdmin: true, admin: { email: "ops@dlogos.xyz", userId: "u2" } });
    expect(resolveActor).toHaveBeenLastCalledWith(expect.any(Function), `Bearer ${TOKEN}`);
  });

  it("role: the caller's role on the input's show, else forbidden; only after the token and the schema", async () => {
    const config = { schema: z.object({ podcastId: z.string() }), auth: "hub" as const, token: TOKEN, role: { allow: ["admin", "host"] as const, podcastId: (i: { podcastId: string }) => i.podcastId } };
    resolveActor.mockResolvedValue({ email: "hal@show.fm", userId: "u" });
    podcastRole.mockResolvedValueOnce("host");
    await expect(guard({ podcastId: "pod" }, config)).resolves.toMatchObject({ role: "host", admin: { email: "hal@show.fm" } });
    expect(podcastRole).toHaveBeenCalledWith("db", { actor: { email: "hal@show.fm", userId: "u" }, podcastId: "pod" });
    podcastRole.mockResolvedValueOnce("manager");
    await expect(guard({ podcastId: "pod" }, config)).rejects.toMatchObject({ code: "forbidden" });
    podcastRole.mockResolvedValueOnce(null);
    await expect(guard({ podcastId: "pod" }, { ...config, messages: { forbidden: "Hosts only." } })).rejects.toMatchObject({ code: "forbidden", userMessage: "Hosts only." });
    podcastRole.mockClear();
    await expect(guard({}, config)).rejects.toMatchObject({ code: "invalid_input" });
    expect(podcastRole).not.toHaveBeenCalled();
  });

  it("auth hub: any verified token with an address; isAdmin only for a dLogos address", async () => {
    requestHeaders.set("cookie", "identity=ok");
    await expect(guard({ name: "a" }, { schema: Input, auth: "hub" })).rejects.toMatchObject({ code: "sign_in" });
    resolveActor.mockResolvedValueOnce({ email: undefined, userId: null });
    await expect(guard({ name: "a" }, { schema: Input, auth: "hub", token: TOKEN })).rejects.toMatchObject({ code: "forbidden" });
    resolveActor.mockResolvedValueOnce({ email: "host@show.fm", userId: "u" });
    await expect(guard({ name: "a" }, { schema: Input, auth: "hub", token: TOKEN })).resolves.toMatchObject({ isAdmin: false, admin: { email: "host@show.fm", userId: "u" } });
    resolveActor.mockResolvedValueOnce({ email: "ops@dlogos.xyz", userId: "u2" });
    await expect(guard({ name: "a" }, { schema: Input, auth: "hub", token: TOKEN })).resolves.toMatchObject({ isAdmin: true, admin: { email: "ops@dlogos.xyz" } });
  });

  it("auth fanToken: the verified token's profile id, or sign_in", async () => {
    await expect(guard({ name: "a" }, { schema: Input, auth: "fanToken", token: "short" })).rejects.toMatchObject({ code: "sign_in" });
    resolvePledgeBacker.mockResolvedValueOnce(null);
    await expect(guard({ name: "a" }, { schema: Input, auth: "fanToken", token: TOKEN })).rejects.toMatchObject({ code: "sign_in" });
    resolvePledgeBacker.mockResolvedValueOnce("fan-profile");
    await expect(guard({ name: "a" }, { schema: Input, auth: "fanToken", token: TOKEN })).resolves.toMatchObject({ fanId: "fan-profile", isAdmin: false });
  });

  it("auth apiKey: the configured header against the env; a missing env is a raw (reported) error", async () => {
    const config = { schema: Input, auth: "apiKey" as const, apiKey: { header: "x-api-key", env: "TEST_GUARD_KEY" } };
    await expect(guard({ name: "a" }, config)).rejects.toThrow("TEST_GUARD_KEY is not set");
    process.env.TEST_GUARD_KEY = "secret-key";
    try {
      await expect(guard({ name: "a" }, config)).rejects.toMatchObject({ code: "unauthorized" });
      requestHeaders.set("x-api-key", "wrong-key!");
      await expect(guard({ name: "a" }, config)).rejects.toMatchObject({ code: "unauthorized" });
      requestHeaders.set("x-api-key", "Bearer secret-key");
      await expect(guard({ name: "a" }, config)).resolves.toMatchObject({ input: { name: "a" } });
      await expect(guard({ name: "a" }, { schema: Input, auth: "apiKey" })).rejects.toThrow("needs config.apiKey");
    } finally {
      delete process.env.TEST_GUARD_KEY;
    }
  });
});

const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)";
const req = (method: string, init: { body?: string; headers?: Record<string, string> } = {}) =>
  new Request("https://dlogos.xyz/api/v2/things?name=Q", {
    method,
    body: init.body,
    headers: { "user-agent": BROWSER, "x-forwarded-for": freshIp(), ...init.headers },
  });

describe("guardRequest (kept routes)", () => {
  it("reads the query for a GET and the JSON body otherwise, with the CORS headers to send", async () => {
    await expect(guardRequest(req("GET"), { schema: Input })).resolves.toMatchObject({ input: { name: "Q" } });
    const post = await guardRequest(req("POST", { body: JSON.stringify({ name: "B" }), headers: { origin: "https://podcastshaper.com" } }), { schema: Input });
    expect(post.input).toEqual({ name: "B" });
    expect(post.headers.get("Access-Control-Allow-Origin")).toBe("https://podcastshaper.com");
    expect(post.headers.get("Access-Control-Allow-Credentials")).toBe("true");
  });

  it("an empty body is {}, a non-JSON one invalid_input; raw overrides both", async () => {
    await expect(guardRequest(req("POST"), { schema: z.object({}) })).resolves.toMatchObject({ input: {} });
    await expect(guardRequest(req("POST", { body: "{nope" }), { schema: Input })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(guardRequest(req("POST", { body: "{nope" }), { schema: Input, raw: { name: "param" } })).resolves.toMatchObject({ input: { name: "param" } });
  });

  it("refuses a method it does not answer", async () => {
    await expect(guardRequest(req("PUT"), { schema: Input, methods: ["GET", "POST"] })).rejects.toMatchObject({ code: "method_not_allowed" });
  });

  it("refuses a foreign origin on a write and a bot, unless the route opts out", async () => {
    const foreign = req("POST", { body: JSON.stringify({ name: "a" }), headers: { origin: "https://evil.example" } });
    await expect(guardRequest(foreign, { schema: Input })).rejects.toMatchObject({ code: "forbidden", details: { check: "origin" } });
    const bot = () => req("GET", { headers: { "user-agent": "curl/8.0.1 something" } });
    await expect(guardRequest(bot(), { schema: Input })).rejects.toMatchObject({ code: "forbidden", details: { check: "bot" } });
    await expect(guardRequest(bot(), { schema: Input, bots: false })).resolves.toMatchObject({ input: { name: "Q" } });
  });

  it("rate limits before the origin and bot checks", async () => {
    const ip = freshIp();
    const bot = () => new Request("https://dlogos.xyz/x?name=a", { headers: { "user-agent": "bot", "x-forwarded-for": ip } });
    const config = { schema: Input, limit: { key: "/x", max: 1 } };
    await expect(guardRequest(bot(), config)).rejects.toMatchObject({ code: "forbidden" });
    await expect(guardRequest(bot(), config)).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("reads the fan or admin token from Authorization", async () => {
    resolvePledgeBacker.mockResolvedValueOnce("fan-9");
    await expect(guardRequest(req("GET", { headers: { authorization: `Bearer ${TOKEN}` } }), { schema: Input, auth: "fanToken" })).resolves.toMatchObject({ fanId: "fan-9" });
    expect(resolvePledgeBacker).toHaveBeenCalledWith("service-client", TOKEN);
  });

  it("answers the CORS preflight; a public read gets *", () => {
    const res = preflight(req("OPTIONS", { headers: { origin: "https://anywhere.example" } }), { cors: "public", methods: ["GET", "OPTIONS"] });
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Access-Control-Allow-Methods")).toBe("GET, OPTIONS");
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBeNull();
    expect(Array.from(routeHeaders(req("GET"), { cors: false }).keys())).toEqual([]);
  });
});
