import { CreateNominationShareSchema } from "@/schemas/nominationShare";

describe("CreateNominationShareSchema (anonymous + platforms)", () => {
  const base = { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@richardheart" };

  it("accepts instagram platform", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, platform: "instagram" });
    expect(r.success).toBe(true);
  });

  it("accepts an anonymous share with sharer_email", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, platform: "x", sharer_email: "a@b.com" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.sharer_email).toBe("a@b.com");
  });

  it("takes a bare handle as @handle (the nomination page's share buttons send one)", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, x_handle: "RichardHeart", platform: "copy_link", anon_id: "a" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.x_handle).toBe("@richardheart");
  });

  it("rejects a handle that is not one", () => {
    expect(CreateNominationShareSchema.safeParse({ ...base, x_handle: "not a handle", platform: "x", anon_id: "a" }).success).toBe(false);
  });

  it("accepts an anonymous share with anon_id", () => {
    const r = CreateNominationShareSchema.safeParse({ ...base, platform: "x", anon_id: "0199-abc" });
    expect(r.success).toBe(true);
  });
});
