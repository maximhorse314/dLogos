/** @jest-environment node */
import { notFound, redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { ok, toEnvelope, toResponse } from "@/lib/guard";

let errorLog: jest.SpyInstance;
beforeEach(() => {
  errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const thrownBy = (f: () => never): unknown => {
  try {
    f();
  } catch (e) {
    return e;
  }
};

describe("ok", () => {
  it("is the full success envelope", () => {
    expect(ok({ data: { id: 1 }, message: "Saved." })).toEqual({ success: true, data: { id: 1 }, message: "Saved.", error: null });
  });
});

describe("toEnvelope", () => {
  it("an AppError keeps its code and the chosen message, else the default; never reported", () => {
    const chosen = Object.assign(new AppError("conflict"), { userMessage: "Already done." });
    expect(toEnvelope(chosen)).toEqual({ success: false, data: null, error: "conflict", message: "Already done." });
    expect(toEnvelope(new AppError("rate_limited"))).toEqual({ success: false, data: null, error: "rate_limited", message: "Too many requests. Please try again later." });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("anything unhandled is reported here and answered as internal, with no internals leaked", () => {
    const env = toEnvelope(new Error("relation \"secret_table\" does not exist"));
    expect(env).toEqual({ success: false, data: null, error: "internal", message: "Something went wrong. Please try again." });
    expect(JSON.stringify(env)).not.toContain("secret_table");
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it("an internal error callService already handled is not reported twice and keeps its message", () => {
    const handled = Object.assign(new AppError("internal", { cause: new Error("x") }), { handled: true, userMessage: "Email us instead." });
    expect(toEnvelope(handled)).toMatchObject({ error: "internal", message: "Email us instead." });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("rethrows Next's redirect() and notFound()", () => {
    expect(() => toEnvelope(thrownBy(() => redirect("/x")))).toThrow();
    expect(() => toEnvelope(thrownBy(() => notFound()))).toThrow();
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe("toResponse", () => {
  it("sends a success envelope as 200 JSON with the guard's headers", async () => {
    const res = toResponse(ok({ data: [1] }), { headers: { "Access-Control-Allow-Origin": "https://dlogos.xyz" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://dlogos.xyz");
    expect(await res.json()).toEqual({ success: true, data: [1], error: null });
  });

  it("maps a thrown error to its registry status", async () => {
    expect(toResponse(new AppError("not_found")).status).toBe(404);
    expect(toResponse(new AppError("rate_limited")).status).toBe(429);
    expect(toResponse(new AppError("method_not_allowed")).status).toBe(405);
    const res = toResponse(new Error("boom"));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ success: false, error: "internal" });
  });

  it("a failure envelope gets its code's status; init.status overrides", () => {
    expect(toResponse({ success: false, data: null, error: "forbidden", message: "No." }).status).toBe(403);
    expect(toResponse({ success: false, data: null, error: "made_up", message: "No." }).status).toBe(500);
    expect(toResponse(ok({ data: 1 }), { status: 201 }).status).toBe(201);
  });

  it("lets Next's errors through", () => {
    expect(() => toResponse(thrownBy(() => notFound()))).toThrow();
  });
});
