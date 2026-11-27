/** @jest-environment node */
import type { Db } from "@/db/client";
import { identityToRestore } from "@/services/auth";

const OWNER = { id: "p-owner", email: "owner@example.com", xHandle: "@owner" };

/** A Drizzle stand-in for the one `profiles` lookup (by `supabase_user_id`), counting the reads. */
function fakeDb(row: typeof OWNER | null) {
  const reads = { count: 0 };
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => {
      reads.count++;
      return row ? [row] : [];
    },
  };
  return { db: { select: () => chain } as unknown as Db, reads };
}

describe("identityToRestore", () => {
  it("restores nothing without a Supabase user (our own token, an email alone)", async () => {
    const { db, reads } = fakeDb(OWNER);
    expect(await identityToRestore(db, { user: null, cookie: null })).toBeNull();
    expect(await identityToRestore(db, { user: undefined, cookie: null })).toBeNull();
    expect(reads.count).toBe(0);
  });

  it("restores a missing cookie for the Supabase user's profile", async () => {
    const { db } = fakeDb(OWNER);
    expect(await identityToRestore(db, { user: { id: "su-owner", email: "owner@example.com" }, cookie: null })).toEqual({ id: "p-owner", email: "owner@example.com", x_handle: "@owner" });
  });

  it("leaves a cookie for the same address alone (letter case ignored), and one when the user has no email", async () => {
    const { db, reads } = fakeDb(OWNER);
    expect(await identityToRestore(db, { user: { id: "su-owner", email: "Owner@Example.com" }, cookie: { email: "owner@example.com" } })).toBeNull();
    expect(await identityToRestore(db, { user: { id: "su-owner", email: undefined }, cookie: { email: "owner@example.com" } })).toBeNull();
    expect(reads.count).toBe(0);
  });

  it("replaces a cookie that names another address", async () => {
    const { db } = fakeDb(OWNER);
    expect(await identityToRestore(db, { user: { id: "su-owner", email: "owner@example.com" }, cookie: { email: "someone.else@example.com" } })).toMatchObject({ id: "p-owner" });
  });

  it("restores nothing for a Supabase user with no profile", async () => {
    const { db } = fakeDb(null);
    expect(await identityToRestore(db, { user: { id: "su-unknown", email: "new@example.com" }, cookie: null })).toBeNull();
  });
});
