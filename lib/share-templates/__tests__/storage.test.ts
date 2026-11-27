import { bucketPathIfUnder } from "../storage";

/**
 * The rule both upload routes lean on: a route may only delete objects in its own
 * namespace, because a nomination row backfilled from the legacy table still points
 * at `share/guest/...` while the hub writes `share/hub/...`. A null here is what
 * keeps one route from removing the other's live image.
 */
describe("bucketPathIfUnder", () => {
  const HUB = "https://proj.supabase.co/storage/v1/object/public/seo-images/share/hub/nomination/jre/saylor/c1.jpg";
  const LEGACY = "https://proj.supabase.co/storage/v1/object/public/seo-images/share/guest/jre/saylor/c1.jpg";

  it("returns the in-bucket path when the url sits under the prefix", () => {
    expect(bucketPathIfUnder(HUB, "share/hub/")).toBe("share/hub/nomination/jre/saylor/c1.jpg");
    expect(bucketPathIfUnder(LEGACY, "share/guest/")).toBe("share/guest/jre/saylor/c1.jpg");
  });

  it("returns null for the OTHER route's namespace — the whole point", () => {
    expect(bucketPathIfUnder(HUB, "share/guest/")).toBeNull();
    expect(bucketPathIfUnder(LEGACY, "share/hub/")).toBeNull();
  });

  it("returns null for an empty, missing or foreign url", () => {
    expect(bucketPathIfUnder(null, "share/hub/")).toBeNull();
    expect(bucketPathIfUnder(undefined, "share/hub/")).toBeNull();
    expect(bucketPathIfUnder("", "share/hub/")).toBeNull();
    expect(bucketPathIfUnder("https://elsewhere.example/share/hub/x.jpg", "share/hub/")).toBeNull();
  });

  it("accepts a bare path, which is what a hand-seeded row can carry", () => {
    expect(bucketPathIfUnder("share/hub/podcast/jre/c2.jpg", "share/hub/")).toBe("share/hub/podcast/jre/c2.jpg");
  });
});
