import { fireEvent, render, screen } from "@testing-library/react";
import {
  DEFAULT_BENEFICIARY_BACKDROP,
  NominationBeneficiaryCard,
} from "@/components/nomination/NominationBeneficiaryCard";
import type { NominationBeneficiary } from "@/components/podcast/pledging/useNominationBeneficiary";

// The fixtures' storage host is OUR project's (utils/imageProxy trusts only that host, read from
// this env var at call time — another project's *.supabase.co bucket is proxied).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";

/**
 * THE CARD RENDERS THE CURATED NAME; THE CONSENT STEP RENDERS THE LEGAL ONE.
 *
 * `name` on this payload is the FROZEN SNAPSHOT — the string the consent text will name — and
 * `display_name` is what an admin retitled the organization to in the directory. The card is the
 * fan-facing surface, so it takes the retitling; nothing here may make the snapshot unreadable,
 * because a rename must never change what somebody is asked to agree to.
 *
 * The link row is the other half: an organization's own destinations help a fan check it out,
 * and a card that quietly renders whatever URL a row holds is a stored-XSS hole on the page
 * where money is decided. Anything that is not http(s) is dropped rather than drawn inert.
 */

const base: NominationBeneficiary = {
  organization: {
    id: "d7edbcc7-0d7f-4491-a583-e02dc99eb07c",
    name: "Center For Humane Technology",
    ein: "823492182",
    website_url: "https://humanetech.com",
    display_description: "Realigning technology with humanity.",
    image_url: null,
  },
  assignment_id: null,
  set_by_role: "admin",
};

function withOrganization(over: Partial<NominationBeneficiary["organization"]>): NominationBeneficiary {
  return { ...base, organization: { ...base.organization, ...over } };
}

describe("the beneficiary card's presentation fields", () => {
  it("renders the curated display name over the legal name", () => {
    render(<NominationBeneficiaryCard beneficiary={withOrganization({ display_name: "Humane Tech" })} />);

    expect(screen.getByText("Humane Tech")).toBeInTheDocument();
    expect(screen.queryByText("Center For Humane Technology")).not.toBeInTheDocument();
  });

  it("falls back to the legal name when no display name is set", () => {
    render(<NominationBeneficiaryCard beneficiary={base} />);

    expect(screen.getByText("Center For Humane Technology")).toBeInTheDocument();
  });

  it("falls back to the legal name on a row from a database without the column", () => {
    // `display_name` is simply absent until 20260818090000 deploys; the card must not care.
    const { organization, ...rest } = base;
    const { display_name: _omitted, ...narrow } = { ...organization, display_name: undefined };
    render(<NominationBeneficiaryCard beneficiary={{ ...rest, organization: narrow }} />);

    expect(screen.getByText("Center For Humane Technology")).toBeInTheDocument();
  });

  it("draws the website and the curated links as external chips", () => {
    render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({
          social_links: [{ name: "X", url: "https://x.com/humanetech" }],
        })}
      />
    );

    const site = screen.getByRole("link", { name: "Website" });
    expect(site).toHaveAttribute("href", "https://humanetech.com");
    expect(site).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(site).toHaveAttribute("target", "_blank");

    expect(screen.getByRole("link", { name: "X" })).toHaveAttribute(
      "href",
      "https://x.com/humanetech"
    );
  });

  it("drops a link that is not http(s) rather than rendering it", () => {
    render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({
          social_links: [
            { name: "Bad", url: "javascript:alert(document.cookie)" },
            { name: "Good", url: "https://humanetech.com/report" },
          ],
        })}
      />
    );

    expect(screen.queryByRole("link", { name: "Bad" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Good" })).toBeInTheDocument();
  });

  it("keeps the row calm: at most four links plus the website", () => {
    render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({
          social_links: Array.from({ length: 8 }, (_, index) => ({
            name: `Link ${index}`,
            url: `https://humanetech.com/${index}`,
          })),
        })}
      />
    );

    expect(screen.getAllByRole("link")).toHaveLength(4);
  });

  /**
   * THE CONTRACT CHANGED WITH THE COMP, and it changed in the card's favour: the approved
   * composition gives the cause column room for a mission line AND the paragraph under it, so
   * the long description is no longer a fallback for a missing short one, it is the supporting
   * copy. The fallback still has to work, which is the second half of this test.
   */
  it("renders the mission and its supporting description, and falls back when there is no mission", () => {
    const both = render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({ long_description: "A longer account of the mission." })}
      />
    );
    expect(screen.getByText("Realigning technology with humanity.")).toBeInTheDocument();
    expect(screen.getByText("A longer account of the mission.")).toBeInTheDocument();
    // Unmounted before the second case, or both trees are in the document and the fallback
    // assertion below would pass on the copy this one just rendered.
    both.unmount();

    render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({
          display_description: "",
          long_description: "A longer account of the mission.",
        })}
      />
    );
    expect(screen.getByText("A longer account of the mission.")).toBeInTheDocument();
  });
  /**
   * THE IMAGERY WINDOW, WHICH IS NEVER EMPTY (founder ruling, 2026-08-19).
   *
   * `backdrop_image_url` fills it when an organization has one and the local default fills it
   * when it does not, so the gradient behind is now only the floor an image decodes over. The
   * two things that must never happen: a broken URL becoming podcast artwork, and the local
   * asset going through the proxy on its way to the browser.
   *
   * The photograph is decorative: the window carries no text and the organization is named in
   * the copy beside it, so the image is `aria-hidden` with an empty alt and a screen reader is
   * told nothing it does not already have.
   */
  it("paints the curated backdrop in the imagery window", () => {
    const { container } = render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({
          backdrop_image_url:
            "https://project.supabase.co/storage/v1/object/public/org-logos/backdrops/org/1-cause.jpg",
        })}
      />
    );

    const backdrop = container.querySelector("img[aria-hidden]");
    // Our own storage host is a trusted passthrough, so the browser gets the URL verbatim
    // rather than a trip through /api/v2/image-proxy — the same call the logo chain makes.
    expect(backdrop).toHaveAttribute(
      "src",
      "https://project.supabase.co/storage/v1/object/public/org-logos/backdrops/org/1-cause.jpg"
    );
  });

  /*
   * RESTATED, NOT RELAXED. This used to assert the opposite — "draws no image at all when there
   * is no backdrop" — which was the shipped contract until the founder ruled the window must
   * always hold a photograph. The old assertion is what would have caught the regression if the
   * ruling had gone the other way, so it is replaced rather than deleted.
   */
  it("falls back to the nature default when there is no backdrop, with or without the column", () => {
    const unset = render(<NominationBeneficiaryCard beneficiary={withOrganization({ backdrop_image_url: null })} />);
    expect(unset.container.querySelector("img[aria-hidden]")).toHaveAttribute(
      "src",
      DEFAULT_BENEFICIARY_BACKDROP
    );
    unset.unmount();

    // A row from a database that has not applied 20260818100000 has no such key at all.
    const { organization, ...rest } = base;
    render(<NominationBeneficiaryCard beneficiary={{ ...rest, organization: { ...organization } }} />);
    expect(document.querySelector("img[aria-hidden]")).toHaveAttribute(
      "src",
      DEFAULT_BENEFICIARY_BACKDROP
    );
  });

  /*
   * THE LOCAL ASSET REACHES THE BROWSER UNTOUCHED.
   *
   * A "/"-rooted same-origin path handed to `getProxiedImageUrl` or an avatar resolver is the
   * g66/g67 mistake: neither treats it as a local file, and the window would render podcast
   * artwork under this organization's mark. Asserted as an exact string plus the absence of
   * every wrapper this repo could put around it, so a well-meaning "just proxy everything"
   * edit fails here rather than in production.
   */
  it("never puts the default through the image proxy", () => {
    const { container } = render(
      <NominationBeneficiaryCard beneficiary={withOrganization({ backdrop_image_url: null })} />
    );

    const src = container.querySelector("img[aria-hidden]")?.getAttribute("src") ?? "";
    expect(src).toBe(DEFAULT_BENEFICIARY_BACKDROP);
    expect(src).toMatch(/^\/images\//);
    expect(src).not.toContain("image-proxy");
    expect(src).not.toContain("/_next/image");
    expect(src).not.toContain("supabase");
    expect(src).not.toContain("?");
  });

  /*
   * A CURATED URL THAT DOES NOT LOAD LANDS ON THE DEFAULT TOO. Before the ruling this was the
   * one path that could still leave the window empty on a row that HAD a backdrop, and it is
   * the reason the fallback is one expression rather than a null check.
   */
  it("falls back to the default when the curated backdrop fails to load", () => {
    const { container } = render(
      <NominationBeneficiaryCard
        beneficiary={withOrganization({
          backdrop_image_url:
            "https://project.supabase.co/storage/v1/object/public/org-logos/backdrops/org/gone.jpg",
        })}
      />
    );

    const backdrop = container.querySelector("img[aria-hidden]") as HTMLImageElement;
    fireEvent.error(backdrop);

    expect(container.querySelector("img[aria-hidden]")).toHaveAttribute(
      "src",
      DEFAULT_BENEFICIARY_BACKDROP
    );
  });

  /* The invariant itself, stated once: whatever the row holds, the window holds a photograph. */
  it("holds a photograph in every state the row can be in", () => {
    for (const backdrop_image_url of [
      null,
      "",
      "not-a-url",
      "https://project.supabase.co/storage/v1/object/public/org-logos/backdrops/org/1-cause.jpg",
    ]) {
      const view = render(
        <NominationBeneficiaryCard beneficiary={withOrganization({ backdrop_image_url })} />
      );
      const src = view.container.querySelector("img[aria-hidden]")?.getAttribute("src");
      expect(src).toBeTruthy();
      view.unmount();
    }
  });
});
