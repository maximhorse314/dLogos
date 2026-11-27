/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from "next";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { sendServiceResult, serviceFail, serviceOk } from "@/lib/api/serviceResult";
import { jsonResponse, routePublicRead, routeSecurity, sendResponse, serviceResultResponse } from "@/lib/api/route";
import { callRoute, closeContractServer, pagesRuntime, type ContractInput, type RouteModule } from "@/__tests__/helpers/apiRoute";

afterAll(closeContractServer);
beforeAll(() => jest.spyOn(console, "warn").mockImplementation(() => {}));

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown;

/** The same reply from a Pages handler (old) and a native route handler (new). */
async function same(pagesHandler: Handler, native: (request: Request) => Promise<Response>, input: ContractInput) {
  const { requestHeaders, ...pages } = await pagesRuntime({ default: pagesHandler }, input);
  const route: RouteModule = { [input.method]: native };
  const app = await callRoute(route, input, requestHeaders);
  expect(app).toEqual(pages);
  return app;
}

let ip = 0;
const fresh = () => ({ "x-forwarded-for": `10.9.0.${++ip}` });

describe("native route-handler helpers reply exactly as their Pages counterparts", () => {
  it("jsonResponse = res.status().json(), with headers and conditional GET", async () => {
    const out = await same(
      (_q, s) => { s.setHeader("Cache-Control", "public, s-maxage=10"); s.status(201).json({ success: true, data: { a: 1 } }); },
      async (request) => jsonResponse(request, { success: true, data: { a: 1 } }, { status: 201, headers: { "Cache-Control": "public, s-maxage=10" } }),
      { method: "GET", path: "/api/n" },
    );
    await same(
      (_q, s) => s.json({ success: true }),
      async (request) => jsonResponse(request, { success: true }),
      { method: "GET", path: "/api/n", headers: { "if-none-match": out.headers.etag } },
    );
  });

  it("sendResponse = res.send() for text", async () => {
    await same(
      (_q, s) => { s.setHeader("Content-Type", "text/xml"); s.status(200).send("<urlset/>"); },
      async (request) => sendResponse(request, "<urlset/>", { headers: { "Content-Type": "text/xml" } }),
      { method: "GET", path: "/api/sitemap.xml" },
    );
  });

  it("serviceResultResponse = sendServiceResult, 204 included", async () => {
    for (const result of [serviceOk({ id: 1 }, "Saved"), serviceFail(404, "not_found", "Not found"), { status: 204, body: { success: true } }]) {
      await same((_q, s) => sendServiceResult(s, result), async (request) => serviceResultResponse(request, result), { method: "POST", path: "/api/s" });
    }
  });
});

describe("routeSecurity / routePublicRead are withApiSecurity / withPublicReadApi", () => {
  const gated = (config: Parameters<typeof withApiSecurity>[2], publicRead = false): [Handler, (r: Request) => Promise<Response>] => [
    async (req, res) => {
      const check = await (publicRead ? withPublicReadApi : withApiSecurity)(req, res, config);
      if (!check || !("success" in check) || !check.success) return;
      res.json({ success: true, data: { ip: check.clientIp } });
    },
    async (request) => {
      const check = await (publicRead ? routePublicRead : routeSecurity)(request, config);
      if ("response" in check) return check.response;
      return jsonResponse(request, { success: true, data: { ip: check.clientIp } }, { headers: check.headers });
    },
  ];

  it("method guard, preflight, CORS and bot checks", async () => {
    const [p, n] = gated({ allowedMethods: ["POST", "OPTIONS"] });
    await same(p, n, { method: "GET", path: "/api/g", headers: fresh() });
    await same(p, n, { method: "OPTIONS", path: "/api/g", headers: { ...fresh(), origin: "https://podcastshaper.com" } });
    await same(p, n, { method: "POST", path: "/api/g", headers: { ...fresh(), origin: "https://podcastshaper.com" } });
    await same(p, n, { method: "POST", path: "/api/g", headers: { ...fresh(), "user-agent": "curl/8.0" } });
    await same(p, n, { method: "POST", path: "/api/g", headers: { ...fresh(), origin: "https://evil.example" } });
    const [pp, pn] = gated({ allowedMethods: ["GET", "OPTIONS"] }, true);
    await same(pp, pn, { method: "GET", path: "/api/g", headers: { ...fresh(), origin: "https://evil.example", "user-agent": "curl/8.0" } });
  });

  it("an unauthenticated caller of an auth-required route gets the same 401", async () => {
    // Both wrappers look the caller up through getBackendSupabaseUser, which logs the lookup
    // and the missing session it finds.
    const lookup = jest.spyOn(console, "log").mockImplementation(() => {});
    const missing = jest.spyOn(console, "error").mockImplementation(() => {});
    const [p, n] = gated({ allowedMethods: ["POST"], requireAuth: true });
    const out = await same(p, n, { method: "POST", path: "/api/auth-only", headers: fresh() });
    expect(out.status).toBe(401);
    expect(lookup).toHaveBeenCalledWith("[getBackendSupabaseUser] Has auth header:", false);
    expect(missing).toHaveBeenCalledWith("Error getting user:", expect.anything());
    lookup.mockRestore();
    missing.mockRestore();
  });

  it("shares the <ip>:<path> rate-limit buckets with the Pages wrappers", async () => {
    const headers = fresh();
    const config = { allowedMethods: ["POST"], rateLimit: { maxRequests: 2, windowMs: 60_000 } };
    const [pagesHandler, native] = gated(config);
    const input: ContractInput = { method: "POST", path: "/api/bucket", headers };
    expect((await pagesRuntime({ default: pagesHandler }, input)).status).toBe(200);
    expect((await callRoute({ POST: native }, input)).status).toBe(200);
    const third = await callRoute({ POST: native }, input);
    expect(third.status).toBe(429);
    expect(JSON.parse(third.body)).toEqual({ success: false, error: "Too many requests. Please try again later." });
  });
});
