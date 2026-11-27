/** @jest-environment node */
// A statement timeout during a partner submit is "try again" (503), never a false "not found";
// the rest of the submit runs on PGlite (services/__tests__/pglite/episodes.pglite.ts).
import type { Db } from "@/db/client";
import { queueEpisodeProcessing } from "@/services/episodes/partner";

/** A Drizzle stand-in whose every query rejects with the given error. */
function failingDb(error: unknown): Db {
  const chain: unknown = new Proxy(() => undefined, {
    get: (_t, prop) => (prop === "then" ? (_ok: unknown, ko: (e: unknown) => unknown) => Promise.resolve().then(() => ko(error)) : chain),
    apply: () => chain,
  });
  return chain as Db;
}

const REQUEST = { token: { id: "tok", daily_request_cap: 5 }, podcast: { slug: "jre" }, episode: { guid: "g1" } };

it("a statement timeout is temporarily_unavailable", async () => {
  const timeout = Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
  await expect(queueEpisodeProcessing(failingDb(timeout), REQUEST)).rejects.toMatchObject({ code: "temporarily_unavailable" });
});

it("Drizzle's wrapped timeout (the driver error as cause) is too", async () => {
  const wrapped = Object.assign(new Error("Failed query"), { cause: { code: "57014" } });
  await expect(queueEpisodeProcessing(failingDb(wrapped), REQUEST)).rejects.toMatchObject({ code: "temporarily_unavailable" });
});

it("any other failure propagates raw", async () => {
  const other = new Error("connection reset");
  await expect(queueEpisodeProcessing(failingDb(other), REQUEST)).rejects.toBe(other);
});
