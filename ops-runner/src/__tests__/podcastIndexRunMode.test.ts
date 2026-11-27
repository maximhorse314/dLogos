// ops-runner/src/__tests__/podcastIndexRunMode.test.ts
// Final review I6: the PM2 index app must poll whatever RUN_MODE the sourced env
// file carries, so an explicit --run-mode argument wins over the env.
import { resolveRunMode } from "../config";

describe("resolveRunMode", () => {
  it("prefers the --run-mode argument over RUN_MODE", () => {
    expect(resolveRunMode(["node", "main.ts", "--run-mode=poll"], { RUN_MODE: "http" })).toBe("poll");
  });

  it("falls back to RUN_MODE, then http", () => {
    expect(resolveRunMode(["node", "main.ts"], { RUN_MODE: "poll" })).toBe("poll");
    expect(resolveRunMode(["node", "main.ts"], {})).toBe("http");
  });
});
