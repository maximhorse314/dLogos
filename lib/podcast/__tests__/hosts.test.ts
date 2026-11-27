import { hostDisplayName, toPodcastHosts } from "../hosts";

describe("toPodcastHosts", () => {
  const embedded = [
    { id: "h2", position: 1, profile_id: "p2", created_at: "2026-01-02", profile: { slug: "co-host", first_name: "Co", last_name: null, x_handle: null, image_url: null } },
    { id: "h1", position: 0, profile_id: "p1", created_at: "2026-01-01", profile: { slug: "jane-doe", first_name: "Jane", last_name: "Doe", x_handle: "@jane", image_url: "https://img/j.png" } },
    { id: "h3", position: 2, profile_id: "p3", created_at: "2026-01-03", profile: null },
  ];

  it("maps embedded rows to hosts, primary first, dropping rows whose profile is gone", () => {
    expect(toPodcastHosts(embedded)).toEqual([
      { id: "h1", profile_id: "p1", position: 0, name: "Jane Doe", slug: "jane-doe", x_handle: "@jane", image_url: "https://img/j.png" },
      { id: "h2", profile_id: "p2", position: 1, name: "Co", slug: "co-host", x_handle: null, image_url: null },
    ]);
  });

  it("is idempotent — already-mapped hosts pass through unchanged", () => {
    const once = toPodcastHosts(embedded);
    expect(toPodcastHosts(once)).toEqual(once);
  });

  it("returns [] for anything that is not an array", () => {
    expect(toPodcastHosts(undefined)).toEqual([]);
    expect(toPodcastHosts({})).toEqual([]);
  });
});

describe("hostDisplayName", () => {
  it("falls back to the slug when the profile has no name", () => {
    expect(hostDisplayName({ first_name: " ", last_name: null, slug: "anon-1" })).toBe("anon-1");
  });
});
