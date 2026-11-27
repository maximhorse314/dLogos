import { nominationHref, pledgeEntryHref, pledgeFlowHref } from "../links";

const pledge = { podcast_slug: "all-in", guest_x_handle: "@dario" };

describe("pledge dashboard links", () => {
  it("prefers the nominee slug over the handle", () => {
    expect(nominationHref(pledge, "dario-amodei-335acb")).toBe("/podcasts/all-in/guests/dario-amodei-335acb");
    expect(pledgeEntryHref(pledge, "dario-amodei-335acb")).toBe("/podcasts/all-in/guests/dario-amodei-335acb#pledge");
  });

  it("falls back to the handle, then to the show without a hash", () => {
    expect(nominationHref(pledge, null)).toMatch(/^\/podcasts\/all-in\/guests\/dario/);
    expect(pledgeEntryHref({ podcast_slug: "all-in", guest_x_handle: null }, null)).toBe("/podcasts/all-in");
    expect(nominationHref({ podcast_slug: "all-in" }, null)).toBe("/podcasts/all-in");
  });

  it("enters the nominate flow on its pledge step only with a slug, returning to the dashboard", () => {
    expect(pledgeFlowHref(pledge, null)).toBeNull();
    const href = pledgeFlowHref(pledge, "dario-amodei-335acb");
    expect(href).not.toBeNull();
    const url = new URL(href as string, "https://x.test");
    expect(url.pathname).toBe("/nominate/pledge");
    expect(url.searchParams.get("entry")).toBe("pledge");
    expect(url.searchParams.get("podcast")).toBe("all-in");
    expect(url.searchParams.get("guest")).toBe("dario-amodei-335acb");
    expect(url.searchParams.get("back")).toBe("/pledges");
  });
});
