import { generatePodGuestUrl } from "@/utils/utils";

describe("generatePodGuestUrl", () => {
  it("builds handle URLs unchanged", () => {
    expect(generatePodGuestUrl("the-joe-rogan-experience", "@elonmusk")).toBe(
      "/podcasts/the-joe-rogan-experience/guests/elonmusk",
    );
  });

  it("accepts a canonical profile slug as the guest identifier (X-less nominees)", () => {
    expect(generatePodGuestUrl("shawn-ryan-show-8d1e5f9a", "don-lemon-52dde4")).toBe(
      "/podcasts/shawn-ryan-show-8d1e5f9a/guests/don-lemon-52dde4",
    );
  });

  it("keeps the Unknown fallback when no identifier is given", () => {
    expect(generatePodGuestUrl("my-podcast", undefined)).toBe("/podcasts/my-podcast/guests/Unknown");
  });

  it("still rejects malformed identifiers", () => {
    expect(generatePodGuestUrl("valid-slug", "@invalid handle")).toBeNull();
    expect(generatePodGuestUrl("valid-slug", "Not A Slug")).toBeNull();
    expect(generatePodGuestUrl("Invalid Slug", "@user")).toBeNull();
  });
});
