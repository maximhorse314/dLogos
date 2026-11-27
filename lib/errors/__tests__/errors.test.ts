/** @jest-environment node */
import { AppError, ERRORS, isAppError, isErrorCode, logEvent, reportError, toAppError } from "@/lib/errors";

afterEach(() => jest.restoreAllMocks());

describe("ERRORS", () => {
  it("gives every code an HTTP status and a user sentence, never a code as the message", () => {
    for (const [code, { status, message }] of Object.entries(ERRORS)) {
      expect(status).toBeGreaterThanOrEqual(400);
      expect(message).toMatch(/^[A-Z].*[.]$/);
      expect(message).not.toContain(code);
    }
    expect(isErrorCode("rate_limited")).toBe(true);
    expect(isErrorCode("Rate limited")).toBe(false);
    expect(isErrorCode("toString")).toBe(false);
  });
});

describe("AppError", () => {
  it("carries a code, details and cause, unhandled and without a user message", () => {
    const cause = new Error("db down");
    const e = new AppError("conflict", { details: { id: "1" }, cause });
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(AppError);
    expect([e.code, e.name, e.details, e.cause, e.handled, e.userMessage]).toEqual(["conflict", "AppError", { id: "1" }, cause, false, undefined]);
    expect(isAppError(e)).toBe(true);
    expect(isAppError(new Error("x"))).toBe(false);
    expect(isAppError({ code: "conflict" })).toBe(false);
  });

  it("toAppError keeps an AppError and wraps anything else as internal, keeping the cause", () => {
    const e = new AppError("not_found");
    expect(toAppError(e)).toBe(e);
    const raw = new TypeError("boom");
    const wrapped = toAppError(raw);
    expect([wrapped.code, wrapped.cause]).toEqual(["internal", raw]);
    expect(toAppError("a string").cause).toBe("a string");
  });
});

describe("logEvent / reportError", () => {
  it("logs errors as plain fields (name, message, code, details, cause)", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    logEvent("error", "x", { error: new AppError("conflict", { details: { a: 1 }, cause: new Error("inner") }), n: 1 });
    const [msg, ctx] = spy.mock.calls[0] as [string, Record<string, Record<string, unknown>>];
    expect(msg).toBe("x");
    expect(ctx.n).toBe(1);
    expect(ctx.error).toMatchObject({ name: "AppError", code: "conflict", details: { a: 1 }, cause: { message: "inner" } });
  });

  it("reportError names where it happened and never throws", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    reportError(new Error("boom"), { where: "service x" });
    expect(spy.mock.calls[0][0]).toBe("[error] service x");
    spy.mockImplementation(() => {
      throw new Error("console broke");
    });
    expect(() => reportError(new Error("again"))).not.toThrow();
  });

  it("logs info and warn at their own level", () => {
    const info = jest.spyOn(console, "info").mockImplementation(() => undefined);
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    logEvent("info", "i");
    logEvent("warn", "w", { k: "v" });
    expect(info).toHaveBeenCalledWith("i", {});
    expect(warn).toHaveBeenCalledWith("w", { k: "v" });
  });
});
