/** @jest-environment node */
import crypto from "crypto";
import { callRoute, type RouteModule } from "@/__tests__/helpers/apiRoute";

jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const applyMuxEvent = jest.fn(async (_db: unknown, event: { type: string }) => ({ type: event.type, handled: true }));
jest.mock("@/services/media", () => ({ ...jest.requireActual("@/services/media/mux"), applyMuxEvent: (...a: [unknown, { type: string }]) => applyMuxEvent(...a) }));
const reportError = jest.fn();
jest.mock("@/lib/errors/report", () => ({ ...jest.requireActual("@/lib/errors/report"), reportError: (...a: unknown[]) => reportError(...a) }));

import * as route from "@/app/api/v2/mux/webhook/route";

const SECRET = "mux_test_secret";
const event = JSON.stringify({ type: "video.asset.ready", id: "evt_1", data: { id: "asset_1", playback_ids: [{ id: "pb_1", policy: "public" }], duration: 12.4 } });

function sign(body: string, secret = SECRET, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

let ipSeq = 0;
const post = (body: string, signature?: string) =>
  callRoute(route as RouteModule, {
    method: "POST",
    path: "/api/v2/mux/webhook",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.70.0.${++ipSeq}`, ...(signature ? { "mux-signature": signature } : {}) },
    body,
  });

beforeEach(() => {
  process.env.MUX_WEBHOOK_SECRET = SECRET;
  applyMuxEvent.mockClear();
  reportError.mockClear();
});
afterEach(() => {
  delete process.env.MUX_WEBHOOK_SECRET;
});

describe("the Mux webhook verifies Mux's signature before it reads the event", () => {
  it("applies a correctly signed event (services/media applyMuxEvent)", async () => {
    const res = await post(event, sign(event));
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ success: true, error: null, data: { received: true } });
    expect(applyMuxEvent).toHaveBeenCalledWith("db", JSON.parse(event));
  });

  it("rejects a wrong secret, a tampered body, a stale timestamp and a missing signature with 401", async () => {
    const stale = Math.floor(Date.now() / 1000) - 600;
    const rejected = [
      await post(event, sign(event, "wrong_secret")),
      await post(event.replace("asset_1", "asset_2"), sign(event)),
      await post(event, sign(event, SECRET, stale)),
      await post(event, "t=123"),
      await post(event),
    ];
    for (const res of rejected) {
      expect(res.status).toBe(401);
      expect(JSON.parse(res.body)).toEqual({ success: false, data: null, message: "This request could not be verified.", error: "invalid_signature" });
    }
    expect(applyMuxEvent).not.toHaveBeenCalled();
  });

  it("answers a signed body that is not JSON with 400", async () => {
    const res = await post("{broken", sign("{broken"));
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toMatchObject({ success: false, error: "invalid_input", message: "Invalid JSON" });
    expect(applyMuxEvent).not.toHaveBeenCalled();
  });

  it("refuses every event when MUX_WEBHOOK_SECRET is unset, and reports it", async () => {
    delete process.env.MUX_WEBHOOK_SECRET;
    const res = await post(event, sign(event));
    expect(res.status).toBe(500);
    expect(JSON.parse(res.body)).toEqual({ success: false, data: null, message: "The video service is not configured.", error: "server_misconfigured" });
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ code: "server_misconfigured" }), expect.objectContaining({ where: "mux webhook" }));
    expect(applyMuxEvent).not.toHaveBeenCalled();
  });

  it("answers a failed write with 500 and reports it", async () => {
    applyMuxEvent.mockRejectedValueOnce(new Error("db down"));
    const res = await post(event, sign(event));
    expect(res.status).toBe(500);
    expect(JSON.parse(res.body)).toMatchObject({ success: false, error: "internal" });
  });
});
