// The Admin Hub's host-card adapter: its input checks, before any write. The reads and writes run on
// PGlite (services/__tests__/pglite/people.pglite.ts).
jest.mock("@/db/client", () => ({ getDb: async () => { throw new Error("no database in this test"); } }));
import { createHostProfile } from "@/services/podcastHosts";

describe("createHostProfile (the hub adapter)", () => {
  it("rejects a missing name, a malformed handle and a non-https image", async () => {
    expect((await createHostProfile(null, { name: " " })).status).toBe(400);
    expect((await createHostProfile(null, { name: "A", x_handle: "not a handle" })).status).toBe(400);
    expect((await createHostProfile(null, { name: "A", image_url: "http://x/y.png" })).status).toBe(400);
  });
});
