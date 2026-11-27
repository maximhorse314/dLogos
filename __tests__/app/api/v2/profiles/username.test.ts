/** @jest-environment node */
// HTTP-only cases of the public profile JSON. The read runs on PGlite (services/__tests__/pglite/people.pglite.ts).
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const getPerson = jest.fn();
jest.mock("@/services/profiles", () => ({ getPerson: (...a: unknown[]) => getPerson(...a) }));

import { GET } from "@/app/api/v2/profiles/[username]/route";

let ip = 0;
const call = (username: string) =>
  GET(new Request(`http://localhost/api/v2/profiles/${username}`, { headers: { "x-forwarded-for": `70.0.0.${++ip}`, "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1" } }), { params: Promise.resolve({ username }) });

beforeEach(() => jest.clearAllMocks());

it("answers the person in the envelope", async () => {
  getPerson.mockResolvedValueOnce({ id: "p1", slug: "ada-1", hosted_podcasts: [] });
  const res = await call("ada");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ success: true, data: { id: "p1", slug: "ada-1", hosted_podcasts: [] }, error: null });
  expect(getPerson).toHaveBeenCalledWith("db", { identifier: "ada" });
});

it("404s an unknown person and 400s a segment with @", async () => {
  getPerson.mockResolvedValueOnce(null);
  const missing = await call("nobody");
  expect(missing.status).toBe(404);
  expect(await missing.json()).toMatchObject({ error: "not_found", message: "Profile not found." });
  expect((await call("@ada")).status).toBe(400);
});
