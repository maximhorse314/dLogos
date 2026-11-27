import {
  normalizeCandidateHandle,
  xNameMatches,
  resolveCatalystCandidates,
  resolveExistingCatalyst,
} from "../services/catalysts/resolve";
import type { CatalystResolverDeps } from "../services/catalysts/types";
import type { PersonRow as NomineeProfile } from "@/services/profiles";
import type { XProfile } from "@/services/xProfiles";
import type { CatalystItem } from "@/schemas/seeding";

function profile(p: Partial<NomineeProfile> & { id: string }): NomineeProfile {
  return {
    slug: `${p.id}-slug`,
    first_name: null,
    last_name: null,
    x_handle: null,
    bio: null,
    image_url: null,
    profile_type: "reserved",
    node_type: "kol",
    x_follower_count: 50_000,
    ...p,
  };
}
function cand(c: Partial<CatalystItem> & { name: string }): CatalystItem {
  return {
    comment: "Covers this.",
    descriptor: "",
    social_url: "",
    image_url: "",
    type: "person",
    x_handle: "",
    catalyst_profile_id: null,
    ...c,
  };
}
function deps(over: Partial<CatalystResolverDeps> = {}) {
  return {
    findProfileByHandle: jest.fn(async (_h: string) => null as NomineeProfile | null),
    findProfilesByName: jest.fn(async (_f: string, _l: string) => [] as NomineeProfile[]),
    lookupX: jest.fn(async (_h: string) => null as XProfile | null),
    createProfileFromX: jest.fn(async (h: string) => profile({ id: `new-${h}`, x_handle: h })),
    ...over,
  };
}
const base = {
  nomineeProfileId: "nominee",
  existingCatalystProfileIds: [] as string[],
  existingCatalystNames: [] as string[],
  platformProfileId: "platform",
};

describe("normalizeCandidateHandle", () => {
  it.each([
    ["@Foo", "foo"],
    ["Foo_Bar", "foo_bar"],
    ["https://x.com/Foo/", "foo"],
    ["twitter.com/foo?s=20", "foo"],
    ["https://www.x.com/@Foo", "foo"],
  ])("%s -> %s", (raw, want) => expect(normalizeCandidateHandle(raw)).toBe(want));

  it.each(["", "x.com/i/lists/1", "has space", "a".repeat(16), "https://substack.com/foo"])(
    "rejects %p",
    (raw) => expect(normalizeCandidateHandle(raw)).toBeNull(),
  );
});

describe("xNameMatches", () => {
  it("people need the last name in the display name", () => {
    expect(xNameMatches("Natalie Brunell", "person", "Natalie Brunell ⚡️")).toBe(true);
    // g29: a shared first name is not enough.
    expect(xNameMatches("Clovis Vinant-Tang", "person", "Clovis Santos")).toBe(false);
  });
  it("organizations need one shared word of 3+ letters", () => {
    expect(xNameMatches("The Hashgraph Association", "org", "Hashgraph")).toBe(true);
    expect(xNameMatches("The Hashgraph Association", "org", "Hedera")).toBe(false);
  });
  it("a missing display name never matches", () => {
    expect(xNameMatches("Jane Doe", "person", null)).toBe(false);
  });
});

describe("resolveCatalystCandidates", () => {
  it("links a handle we already have, with no paid lookup", async () => {
    const d = deps({
      findProfileByHandle: jest.fn(async () =>
        profile({ id: "p1", x_handle: "@pete_rizzo_", first_name: "Pete", last_name: "Rizzo" }),
      ),
    });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Pete Rizzo", x_handle: "@Pete_Rizzo_" })] });
    expect(out.accepted[0].item).toMatchObject({ catalyst_profile_id: "p1", x_handle: "pete_rizzo_", name: "Pete Rizzo" });
    expect(out.accepted[0].source).toBe("db_handle");
    expect(d.lookupX).not.toHaveBeenCalled();
  });

  it("links by exact name and uses OUR stored handle, not the model's", async () => {
    const d = deps({
      findProfilesByName: jest.fn(async () => [
        profile({ id: "p2", first_name: "Natalie", last_name: "Brunell", x_handle: "@natbrunell" }),
      ]),
    });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Natalie Brunell", x_handle: "natbrunellx" })] });
    expect(out.accepted[0].item.x_handle).toBe("natbrunell");
    expect(out.accepted[0].source).toBe("db_name");
    expect(d.lookupX).not.toHaveBeenCalled();
  });

  it("breaks a same-name tie with the bio, else falls through to the X lookup", async () => {
    const twins = [
      profile({ id: "a", first_name: "David", last_name: "Smith", x_handle: "@dsmith_btc", bio: "Bitcoin journalist" }),
      profile({ id: "b", first_name: "David", last_name: "Smith", x_handle: "@dsmith_chef", bio: "Chef" }),
    ];
    const d = deps({ findProfilesByName: jest.fn(async () => twins) });
    const hit = await resolveCatalystCandidates(d, {
      ...base,
      candidates: [cand({ name: "David Smith", x_handle: "dsmith", descriptor: "Bitcoin journalist" })],
    });
    expect(hit.accepted[0].item.catalyst_profile_id).toBe("a");

    const d2 = deps({ findProfilesByName: jest.fn(async () => twins) });
    await resolveCatalystCandidates(d2, { ...base, candidates: [cand({ name: "David Smith", x_handle: "dsmith", descriptor: "Writer" })] });
    expect(d2.lookupX).toHaveBeenCalledWith("dsmith");
  });

  it("skips the name step for a single-token name", async () => {
    const d = deps();
    await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Naval", x_handle: "naval" })] });
    expect(d.findProfilesByName).not.toHaveBeenCalled();
    expect(d.lookupX).toHaveBeenCalledWith("naval");
  });

  it("creates a profile only after an active account, a last-name match and the follower floor", async () => {
    const account = { handle: "@x", id: "1", name: "Jane Doe", bio: null, avatarUrl: "https://pbs/a.jpg", followers: 12_000 };
    const d = deps({ lookupX: jest.fn(async () => account) });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Jane Doe", x_handle: "janedoe" })] });
    expect(d.createProfileFromX).toHaveBeenCalledWith("@janedoe", account);
    expect(out.accepted[0].source).toBe("x_lookup");
  });

  it.each([
    [{ handle: "@x", id: "1", name: "Clovis Santos", bio: null, avatarUrl: null, followers: 90_000 }, "name_mismatch"],
    [{ handle: "@x", id: "1", name: "Jane Doe", bio: null, avatarUrl: null, followers: 9_999 }, "below_follower_floor"],
    [null, "not_found"],
  ])("rejects %p as %s without creating anything", async (account, reason) => {
    const d = deps({ lookupX: jest.fn(async () => account) });
    const name = reason === "name_mismatch" ? "Clovis Vinant-Tang" : "Jane Doe";
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name, x_handle: "someone" })] });
    expect(out.rejected[0].reason).toBe(reason);
    expect(d.createProfileFromX).not.toHaveBeenCalled();
  });

  it("records an unavailable lookup rather than guessing", async () => {
    const d = deps({ lookupX: jest.fn(async () => { throw new Error("actor down"); }) });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Jane Doe", x_handle: "janedoe" })] });
    expect(out.rejected[0].reason).toBe("lookup_unavailable");
  });

  it("excludes the nominee (by profile id) and the platform account", async () => {
    const d = deps({
      findProfileByHandle: jest.fn(async (h: string) =>
        h === "@guest" ? profile({ id: "nominee", x_handle: "@guest" }) : profile({ id: "platform", x_handle: "@dlogosxyz" }),
      ),
    });
    const out = await resolveCatalystCandidates(d, {
      ...base,
      candidates: [cand({ name: "The Guest", x_handle: "guest" }), cand({ name: "dLogos", x_handle: "dlogosxyz" })],
    });
    expect(out.rejected.map((r) => r.reason)).toEqual(["is_nominee", "is_platform"]);
  });

  it("skips existing catalysts and duplicates, checking names before any lookup", async () => {
    const d = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "p1", x_handle: "@a" })) });
    const out = await resolveCatalystCandidates(d, {
      ...base,
      existingCatalystNames: ["Already Here"],
      existingCatalystProfileIds: ["p1"],
      candidates: [cand({ name: "Already Here", x_handle: "zzz" }), cand({ name: "Alpha One", x_handle: "a" })],
    });
    expect(out.rejected.map((r) => r.reason)).toEqual(["already_catalyst", "already_catalyst"]);
    expect(d.lookupX).not.toHaveBeenCalled();
  });

  it("stops at 6 and never looks up the rest", async () => {
    const d = deps({
      findProfileByHandle: jest.fn(async (h: string) => profile({ id: `id-${h}`, x_handle: h, first_name: h })),
    });
    const candidates = Array.from({ length: 8 }, (_, i) => cand({ name: `Person ${i}`, x_handle: `p${i}` }));
    const out = await resolveCatalystCandidates(d, { ...base, candidates });
    expect(out.accepted).toHaveLength(6);
    expect(out.rejected.filter((r) => r.reason === "over_cap")).toHaveLength(2);
    expect(d.findProfileByHandle).toHaveBeenCalledTimes(6);
  });

  it("never trusts a model-supplied catalyst_profile_id", async () => {
    const d = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "real", x_handle: "@a" })) });
    const out = await resolveCatalystCandidates(d, {
      ...base,
      candidates: [cand({ name: "Alpha One", x_handle: "a", catalyst_profile_id: "11111111-1111-1111-1111-111111111111" })],
    });
    expect(out.accepted[0].item.catalyst_profile_id).toBe("real");
  });

  it("applies the floor to a stored follower count, and lets an unknown count through", async () => {
    const small = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "s", x_handle: "@s", x_follower_count: 500 })) });
    expect((await resolveCatalystCandidates(small, { ...base, candidates: [cand({ name: "Small One", x_handle: "s" })] })).rejected[0].reason).toBe("below_follower_floor");
    const unknown = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "u", x_handle: "@u", x_follower_count: null })) });
    expect((await resolveCatalystCandidates(unknown, { ...base, candidates: [cand({ name: "Unknown One", x_handle: "u" })] })).accepted).toHaveLength(1);
  });

  it("rejects a candidate with no usable handle", async () => {
    const out = await resolveCatalystCandidates(deps(), { ...base, candidates: [cand({ name: "No Handle", x_handle: "" })] });
    expect(out.rejected[0].reason).toBe("no_handle");
  });
});

describe("resolveExistingCatalyst", () => {
  it("uses a profile we already have", async () => {
    const d = deps({ findProfileByHandle: jest.fn(async () => profile({ id: "p", x_handle: "@a" })) });
    expect(await resolveExistingCatalyst(d, { name: "Alpha", handle: "a" })).toMatchObject({ id: "p" });
  });
  it("creates from X with the lenient name rule and no follower floor", async () => {
    const d = deps({ lookupX: jest.fn(async () => ({ handle: "@x", id: "1", name: "Hashgraph", bio: null, avatarUrl: null, followers: 40 })) });
    expect(await resolveExistingCatalyst(d, { name: "The Hashgraph Association", handle: "hashgraph" })).toMatchObject({ id: "new-@hashgraph" });
  });
  it("reports an unavailable lookup", async () => {
    const d = deps({ lookupX: jest.fn(async () => { throw new Error("down"); }) });
    expect(await resolveExistingCatalyst(d, { name: "A", handle: "a" })).toEqual({ reason: "lookup_unavailable" });
  });
});

describe("final review fixes: never link the wrong person", () => {
  it("never links a same-named fan by name (no follower count, different handle)", async () => {
    const fan = profile({
      id: "fan", first_name: "Chris", last_name: "Anderson", x_handle: "@canderson_92",
      profile_type: "user", node_type: "fan", x_follower_count: null,
    });
    const d = deps({ findProfilesByName: jest.fn(async () => [fan]) });
    const out = await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Chris Anderson", x_handle: "TEDchris" })] });
    expect(out.accepted.map((a) => a.profile.id)).not.toContain("fan");
    expect(d.lookupX).toHaveBeenCalledWith("tedchris");
  });

  it("a name match needs a public-figure profile with a known count at the floor", async () => {
    const unknownCount = profile({ id: "r", first_name: "Jane", last_name: "Doe", x_handle: "@janedoe", x_follower_count: null });
    const d = deps({ findProfilesByName: jest.fn(async () => [unknownCount]) });
    await resolveCatalystCandidates(d, { ...base, candidates: [cand({ name: "Jane Doe", x_handle: "jdoe" })] });
    expect(d.lookupX).toHaveBeenCalledWith("jdoe");
  });
});

describe("xNameMatches: short surnames must match a whole word", () => {
  it.each([
    ["Fei-Fei Li", "Elizabeth Holmes", false],
    ["Kai Lee", "Kaleena Smith", false],
    ["Natalie Brunell", "NatBrunell", true],
    ["Kai Lee", "Kai Lee", true],
  ])("%s vs %s -> %s", (name, display, want) => {
    expect(xNameMatches(name, "person", display)).toBe(want);
  });
});
