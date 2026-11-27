import { parseOgQuery } from "../params";
import { DEFAULT_TONE } from "@/lib/share-templates/config";

/** The screenshot service's `/og` query contract, as `pages/og.tsx` read it. */
describe("parseOgQuery", () => {
  const ids = { podcastSlug: "jre", xHandle: "saylor" };

  it("reads a guest_share request", () => {
    expect(parseOgQuery({ template: "guest_share", tone: "rally", customText: "hi", ...ids })).toEqual({
      template: "guest_share",
      toneId: "rally",
      customText: "hi",
      ...ids,
    });
  });

  it("falls back to the default tone for an unknown or repeated one", () => {
    expect(parseOgQuery({ template: "guest_share", tone: "loud", ...ids })?.toneId).toBe(DEFAULT_TONE);
    expect(parseOgQuery({ template: "guest_share", tone: ["rally", "hype"], ...ids })?.toneId).toBe(DEFAULT_TONE);
  });

  it("caps customText at 200 characters", () => {
    expect(parseOgQuery({ template: "guest_share", customText: "x".repeat(300), ...ids })?.customText).toHaveLength(200);
  });

  it.each([
    ["no template", {}],
    ["an unknown template", { template: "nope", ...ids }],
    ["a repeated template", { template: ["guest_share", "guest_share"], ...ids }],
    ["a known template with no renderer", { template: "podcast_share", ...ids }],
    ["a missing podcastSlug", { template: "guest_share", xHandle: "saylor" }],
    ["a missing xHandle", { template: "guest_share", podcastSlug: "jre" }],
  ])("is a 404 for %s", (_label, query) => {
    expect(parseOgQuery(query)).toBeNull();
  });
});
