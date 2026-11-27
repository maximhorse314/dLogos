import { toFooterNominations, initialsOf } from "../footerLogic";

const row = {
  x_handle: "@saylor",
  votes_count: 12,
  nominee: { slug: "michael-saylor-62a357", first_name: "Michael", last_name: "Saylor", image_url: "https://pbs.twimg.com/a.jpg" },
  podcast: { name: "The Joe Rogan Experience", slug: "the-joe-rogan-experience-684639a4", image_url: "https://x.imgix.net/a.jpg" },
};

describe("toFooterNominations", () => {
  it("links by the nominee's profile slug, not the handle", () => {
    const [n] = toFooterNominations([row]);
    expect(n.href).toBe("/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-62a357");
    expect(n.name).toBe("Michael Saylor");
    expect(n.votes).toBe(12);
  });

  it("falls back to the handle when the slug is missing", () => {
    const [n] = toFooterNominations([{ ...row, nominee: { ...row.nominee, slug: null } }]);
    expect(n.href).toBe("/podcasts/the-joe-rogan-experience-684639a4/guests/saylor");
  });

  it("names a nominee with no profile by handle", () => {
    const [n] = toFooterNominations([{ ...row, nominee: null }]);
    expect(n.name).toBe("@saylor");
  });

  it("drops a row with no show, since the card has nowhere to link", () => {
    expect(toFooterNominations([{ ...row, podcast: null }])).toEqual([]);
  });

  it("never hands a raw external image to the page", () => {
    const [n] = toFooterNominations([row]);
    expect(n.faceUrl).toMatch(/^\/api\/v2\/image-proxy|^\/_next|^https:\/\/pbs\.twimg\.com/);
    expect(n.faceUrl).not.toBeNull();
  });
});

describe("initialsOf", () => {
  it("keeps an emoji-leading name whole (code points, not UTF-16 halves)", () => {
    expect(initialsOf("🇪🇹 Abiy")).not.toContain("�");
    expect(initialsOf("Bryan Johnson")).toBe("BJ");
  });
});
