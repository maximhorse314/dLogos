import {
  displayNameMatches,
  verifyWebPersonXHandle,
} from "@/services/webPeopleSearch/verifyX";
import type { XProfile } from "@/services/xProfiles";
import { AppError } from "@/lib/errors";

describe("displayNameMatches", () => {
  it("matches when a name token appears in the display name", () => {
    expect(displayNameMatches("Jane Doe", "Jane 🚀 building things")).toBe(true);
  });

  it("matches partial/initialed display names via token substring", () => {
    // Real-world: X display names often shorten the name.
    expect(displayNameMatches("Clovis Vinant-Tang", "Clovis VT")).toBe(true);
  });

  it("matches across diacritics", () => {
    expect(displayNameMatches("José Álvarez", "jose alvarez")).toBe(true);
  });

  it("falls back to short tokens when no token is >= 3 chars", () => {
    expect(displayNameMatches("Bo Xu", "Bo Xu")).toBe(true);
  });

  it("errs open on an empty or symbol-only display name", () => {
    expect(displayNameMatches("Jane Doe", "✨✨✨")).toBe(true);
    expect(displayNameMatches("Jane Doe", "")).toBe(true);
  });

  it("rejects a display name with zero token overlap", () => {
    expect(displayNameMatches("Clovis Vinant-Tang", "Crypto Larry")).toBe(false);
  });
});

describe("verifyWebPersonXHandle", () => {
  const account = (over: Partial<XProfile>): XProfile => ({ handle: "@janedoe", id: "1", name: "Jane Doe", bio: null, avatarUrl: null, followers: 10, ...over });
  const deps = (impl: (handle: string) => Promise<XProfile | null>) => ({ getProfile: jest.fn(impl) });

  it("returns not_found when there is no active account", async () => {
    const d = deps(async () => null);
    await expect(verifyWebPersonXHandle("@clovistang", "Clovis Vinant-Tang", d)).resolves.toEqual({ status: "not_found" });
    expect(d.getProfile).toHaveBeenCalledWith("@clovistang");
  });

  it("returns verified with the display name, the full-size avatar and the follower count when the account matches", async () => {
    const d = deps(async () => account({ avatarUrl: "https://pbs.twimg.com/profile_images/1/pic.jpg" }));
    await expect(verifyWebPersonXHandle("@janedoe", "Jane Doe", d)).resolves.toEqual({
      status: "verified",
      displayName: "Jane Doe",
      avatarUrl: "https://pbs.twimg.com/profile_images/1/pic.jpg",
      followers: 10,
    });
  });

  it("returns name_mismatch when the account belongs to a clearly different person", async () => {
    const d = deps(async () => account({ name: "Crypto Larry" }));
    await expect(verifyWebPersonXHandle("@clovistang", "Clovis Vinant-Tang", d)).resolves.toEqual({ status: "name_mismatch", displayName: "Crypto Larry" });
  });

  it("returns unavailable (fail-open) when X cannot be read", async () => {
    const d = deps(async () => {
      throw new AppError("unavailable");
    });
    await expect(verifyWebPersonXHandle("@janedoe", "Jane Doe", d)).resolves.toEqual({ status: "unavailable" });
  });

  it("verifies with a null display name when the account has none", async () => {
    const d = deps(async () => account({ name: "" }));
    await expect(verifyWebPersonXHandle("@janedoe", "Jane Doe", d)).resolves.toEqual({ status: "verified", displayName: null, avatarUrl: null, followers: 10 });
  });
});
