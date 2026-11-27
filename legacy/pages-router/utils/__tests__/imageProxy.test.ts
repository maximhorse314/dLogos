/**
 * A third-party host's own Supabase-hosted podcast artwork must be proxied,
 * not treated as "our own storage" and served raw — see BLD-2479 (share card
 * podcast/show artwork silently falling back to initials on prod).
 */

const OWN_SUPABASE_URL = "https://dicjduxihmitmrniptqe.supabase.co";

describe("getProxiedImageUrl / isTrustedCDN", () => {
  const original = process.env.NEXT_PUBLIC_SUPABASE_URL;

  beforeEach(() => {
    jest.resetModules();
    process.env.NEXT_PUBLIC_SUPABASE_URL = OWN_SUPABASE_URL;
  });

  afterAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = original;
  });

  it("proxies a THIRD-PARTY project's supabase.co-hosted image instead of trusting it", () => {
    const { getProxiedImageUrl } = require("@/utils/imageProxy");
    const thirdParty =
      "https://fcohnidutbnilldvhkxw.supabase.co/storage/v1/object/public/Images/icon.png";
    const result = getProxiedImageUrl(thirdParty);
    expect(result).toBe(`/api/v2/image-proxy?url=${encodeURIComponent(thirdParty)}`);
  });

  it("still trusts OUR OWN project's supabase.co host and leaves it unproxied", () => {
    const { getProxiedImageUrl } = require("@/utils/imageProxy");
    const ours = `${OWN_SUPABASE_URL}/storage/v1/object/public/seo-images/podcast/cover.jpg`;
    expect(getProxiedImageUrl(ours)).toBe(ours);
  });

  it("still trusts the other documented CDNs unconditionally", () => {
    const { getProxiedImageUrl } = require("@/utils/imageProxy");
    const megaphone =
      "https://megaphone.imgix.net/podcasts/abc/image/def.jpg?max-w=3000&max-h=3000";
    expect(getProxiedImageUrl(megaphone)).toBe(megaphone);
  });

  it("degrades safely (proxies rather than trusts) when the env var is unset", () => {
    jest.resetModules();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const { getProxiedImageUrl } = require("@/utils/imageProxy");
    const anySupabase = "https://someoneelse.supabase.co/storage/v1/object/public/x.png";
    expect(getProxiedImageUrl(anySupabase)).toBe(`/api/v2/image-proxy?url=${encodeURIComponent(anySupabase)}`);
  });
});
