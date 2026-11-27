/** @jest-environment node */
const db = { fake: "db" };
const getDb = jest.fn(async () => db);
jest.mock("@/db/client", () => ({ getDb: () => getDb() }));

import { notFound, redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";

let errorLog: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  errorLog = jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const reported = () => errorLog.mock.calls.map((c) => c[0] as string);

describe("callService", () => {
  it("injects db, runs the service and returns its output when there are no effects", async () => {
    const service = jest.fn(async (_db: unknown, input: { n: number }) => ({ doubled: input.n * 2 }));
    expect(await callService(service, { n: 2 })).toEqual({ data: { doubled: 4 }, message: undefined });
    expect(service).toHaveBeenCalledWith(db, { n: 2 });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("runs effects on success: their projection and message win", async () => {
    const effects = jest.fn(() => ({ data: "projected", message: "Done." }));
    expect(await callService(async () => ({ secret: 1 }), {}, effects)).toEqual({ data: "projected", message: "Done." });
    expect(effects).toHaveBeenCalledWith({ ok: true, data: { secret: 1 } });
  });

  it("keeps the output when effects return only a message, and awaits async effects", async () => {
    expect(await callService(async () => 7, {}, async () => ({ message: "Saved." }))).toEqual({ data: 7, message: "Saved." });
  });

  it("an expected failure (AppError): effects see it, choose the message; rethrown handled, not reported", async () => {
    const effects = jest.fn((_outcome: unknown) => ({ message: "That pairing can't be voted for yet." }));
    const thrown = await callService(async () => {
      throw new AppError("conflict", { details: { id: 1 } });
    }, {}, effects).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(AppError);
    expect(thrown).toMatchObject({ code: "conflict", handled: true, userMessage: "That pairing can't be voted for yet." });
    expect(effects.mock.calls[0][0]).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("an expected failure without a message from effects gets the registry default", async () => {
    const thrown = await callService(async () => {
      throw new AppError("not_found");
    }, {}, () => ({})).catch((e: unknown) => e);
    expect(thrown).toMatchObject({ code: "not_found", handled: true, userMessage: "We couldn't find that." });
  });

  it("an unexpected throw becomes internal (cause kept), is reported once here, and effects still run", async () => {
    const raw = new Error("connection reset");
    const effects = jest.fn((_outcome: unknown) => ({ message: "Try again." }));
    async function insertThing(): Promise<never> {
      throw raw;
    }
    const thrown = await callService(insertThing, {}, effects).catch((e: unknown) => e);
    expect(thrown).toMatchObject({ code: "internal", cause: raw, handled: true, userMessage: "Try again." });
    expect(effects.mock.calls[0][0]).toMatchObject({ ok: false, error: { code: "internal" } });
    expect(reported()).toEqual(["[error] service insertThing"]);
  });

  it("a missing database connection is an unexpected failure too", async () => {
    getDb.mockRejectedValueOnce(new Error("DATABASE_URL_POOLER is not set"));
    const service = jest.fn();
    await expect(callService(service, {})).rejects.toMatchObject({ code: "internal", handled: true });
    expect(service).not.toHaveBeenCalled();
    expect(reported()).toHaveLength(1);
  });

  it("effects throwing on success: reported, the completed write still succeeds with the defaults", async () => {
    const out = await callService(async () => ({ id: "1" }), {}, () => {
      throw new Error("posthog down");
    });
    expect(out).toEqual({ data: { id: "1" }, message: undefined });
    expect(reported()).toEqual(["[error] effects of anonymous"]);
  });

  it("effects throwing on failure: reported, the error keeps the default message", async () => {
    const thrown = await callService(async () => {
      throw new AppError("forbidden");
    }, {}, () => {
      throw new Error("bad effects");
    }).catch((e: unknown) => e);
    expect(thrown).toMatchObject({ code: "forbidden", handled: true, userMessage: "You can't do that." });
    expect(reported()).toHaveLength(1);
  });

  it("lets Next's redirect() and notFound() through, from the service or from effects", async () => {
    await expect(callService(async () => redirect("/elsewhere"), {})).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    await expect(callService(async () => 1, {}, () => notFound())).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_HTTP_ERROR_FALLBACK;404") });
    expect(errorLog).not.toHaveBeenCalled();
  });
});
