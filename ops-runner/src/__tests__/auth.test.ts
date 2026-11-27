import type { Request, Response, NextFunction } from "express";

function loadAuth(apiKey: string | undefined) {
  let mod!: typeof import("../http/auth");
  jest.isolateModules(() => {
    delete process.env.WORKER_API_KEY;
    if (apiKey !== undefined) process.env.WORKER_API_KEY = apiKey;
    mod = require("../http/auth");
  });
  return mod;
}

function mockReqRes(providedKey?: string) {
  const req = { header: (n: string) => (n === "x-api-key" ? providedKey : undefined) } as unknown as Request;
  const resMock: { statusCode: number; body: unknown; status: (c: number) => typeof resMock; json: (b: unknown) => typeof resMock } = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) { resMock.statusCode = code; return resMock; },
    json(b: unknown) { resMock.body = b; return resMock; },
  };
  const res = resMock as unknown as Response & { statusCode: number; body: unknown };
  const next = jest.fn() as unknown as NextFunction;
  return { req, res, next };
}

describe("apiKeyAuth", () => {
  it("calls next() when the key matches", () => {
    const { apiKeyAuth } = loadAuth("secret");
    const { req, res, next } = mockReqRes("secret");
    apiKeyAuth(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect((res as any).statusCode).toBe(200);
  });

  it("returns 401 when the key is wrong", () => {
    const { apiKeyAuth } = loadAuth("secret");
    const { req, res, next } = mockReqRes("nope");
    apiKeyAuth(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect((res as any).statusCode).toBe(401);
    expect((res as any).body).toEqual({ success: false, error: "Unauthorized", data: null });
  });

  it("returns 401 when no key is provided", () => {
    const { apiKeyAuth } = loadAuth("secret");
    const { req, res, next } = mockReqRes(undefined);
    apiKeyAuth(req, res, next);
    expect((res as any).statusCode).toBe(401);
  });

  it("returns 401 when the server has no key configured", () => {
    const { apiKeyAuth } = loadAuth(undefined);
    const { req, res, next } = mockReqRes("anything");
    apiKeyAuth(req, res, next);
    expect((res as any).statusCode).toBe(401);
  });

  it("returns 401 when the server key is an empty string", () => {
    const { apiKeyAuth } = loadAuth("");
    const { req, res, next } = mockReqRes("anything");
    apiKeyAuth(req, res, next);
    expect((res as any).statusCode).toBe(401);
  });
});
