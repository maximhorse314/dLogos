/** @jest-environment node */
/**
 * ops-runner imports `callService`, `AppError` and the rest of `lib/errors` under plain Node, where
 * `next` and `react` do not exist: none of them may reach either, directly or through a barrel.
 */
jest.mock("next/navigation", () => {
  throw new Error("next/navigation was imported by framework-free code");
});
jest.mock("next/server", () => {
  throw new Error("next/server was imported by framework-free code");
});
jest.mock("next/headers", () => {
  throw new Error("next/headers was imported by framework-free code");
});
jest.mock("next/cache", () => {
  throw new Error("next/cache was imported by framework-free code");
});
jest.mock("react", () => {
  throw new Error("react was imported by framework-free code");
});
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));

describe("framework-free backend core", () => {
  it("loads callService and lib/errors without next or react, and still passes Next's signals through", async () => {
    const { callService } = await import("@/lib/services/callService");
    const { AppError, isFrameworkSignal } = await import("@/lib/errors");
    await expect(callService(async () => 1, {})).resolves.toEqual({ data: 1, message: undefined });
    await expect(callService(async () => { throw new AppError("conflict"); }, {})).rejects.toMatchObject({ code: "conflict", handled: true });
    const redirectLike = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/x;307;" });
    expect(isFrameworkSignal(redirectLike)).toBe(true);
    await expect(callService(async () => { throw redirectLike; }, {})).rejects.toBe(redirectLike);
    expect(isFrameworkSignal(new Error("plain"))).toBe(false);
  });

  it("the guard is real: the boundary-only module that does import next fails here", async () => {
    await expect(import("@/lib/errors/next")).rejects.toThrow("next/navigation was imported");
  });
});
