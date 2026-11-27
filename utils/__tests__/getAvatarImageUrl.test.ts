import { getAvatarImageUrl } from "@/utils/utils";

describe("getAvatarImageUrl", () => {
  it("passes a full URL through", () => {
    expect(getAvatarImageUrl("https://pbs.twimg.com/profile_images/1/a.jpg")).toBe("https://pbs.twimg.com/profile_images/1/a.jpg");
  });

  it("serves a root-relative path from this site, not the avatars bucket", () => {
    // The bucket URL built from "/faces/x.jpg" is ".../avatars///faces/x.jpg", always a 400.
    expect(getAvatarImageUrl("/faces/sam_altman.jpg")).toBe("/faces/sam_altman.jpg");
  });

  it("resolves a bare storage filename against the bucket", () => {
    expect(getAvatarImageUrl("x_avatar_maya.jpg")).toMatch(/\/storage\/v1\/object\/public\/avatars\/.*x_avatar_maya\.jpg$/);
  });

  it("is null for nothing", () => {
    expect(getAvatarImageUrl(null)).toBeNull();
    expect(getAvatarImageUrl("  ")).toBeNull();
  });
});
