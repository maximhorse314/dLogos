import { render, screen } from "@testing-library/react";
import { BeneficiaryOrganizationPicker } from "@/components/admin/pledges/BeneficiaryOrganizationPicker";
import type { VerifiedOrganization } from "@/interfaces/pledge";

/**
 * THE ROW AN ADMIN CHOOSES A BENEFICIARY FROM.
 *
 * It listed a name, a nine-digit EIN and a 32px mark, which is not enough to tell one charity
 * from another — and the picker is where the choice of who receives a fan's money is actually
 * made. These tests pin what a row must carry, and pin the two absences that are honest answers
 * rather than defects: an organization with no logo shows initials, never someone else's
 * picture, and an organization with no description shows no description line at all.
 */

const org = (over: Partial<VerifiedOrganization> = {}): VerifiedOrganization =>
  ({
    id: "org-1",
    name: "Center For Humane Technology",
    website_url: "https://humanetech.com",
    display_description:
      "Center For Humane Technology is a nonprofit organization focused on science and technology.",
    ein: "823492182",
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
    image_url: null,
    ...over,
  }) as VerifiedOrganization;

const renderPicker = (organizations: VerifiedOrganization[]) =>
  render(
    <BeneficiaryOrganizationPicker
      organizations={organizations}
      value={null}
      onChange={() => {}}
    />
  );

describe("BeneficiaryOrganizationPicker option rows", () => {
  it("renders the organization's mission on the row", () => {
    renderPicker([org()]);

    expect(
      screen.getByText(/nonprofit organization focused on science and technology/i)
    ).toBeInTheDocument();
  });

  it("renders nothing where a mission would go when the organization has none", () => {
    renderPicker([org({ display_description: "" })]);

    expect(screen.getByText("Center For Humane Technology")).toBeInTheDocument();
    expect(screen.queryByText(/nonprofit organization focused/i)).not.toBeInTheDocument();
  });

  it("renders a proxied logo, upsized past every.org's 24px thumbnail", () => {
    renderPicker([
      org({
        image_url:
          "https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_24,h_24,dpr_2/c_crop,ar_24:24/q_auto,f_auto,fl_progressive/profile_pics/abc123",
      }),
    ]);

    const logo = screen.getByAltText("Center For Humane Technology logo") as HTMLImageElement;
    /* Every https host goes to next/image as it is (no proxy), upsized. */
    expect(logo.getAttribute("src")).toMatch(/^https:\/\/res\.cloudinary\.com\/everydotorg\//);
    expect(logo.getAttribute("src")).toContain("w_192,h_192");
  });

  it("unwraps a logo stored as an old /api/v2/image-proxy?url= value, then upsizes it", () => {
    const source =
      "https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_24,h_24,dpr_2/c_crop,ar_24:24/q_auto,f_auto,fl_progressive/profile_pics/abc123";
    renderPicker([org({ image_url: `/api/v2/image-proxy?url=${encodeURIComponent(source)}` })]);

    expect(screen.getByAltText("Center For Humane Technology logo")).toHaveAttribute(
      "src",
      source.replace("w_24,h_24", "w_192,h_192"),
    );
  });

  it("serves an admin-curated storage logo straight from the bucket", () => {
    // An https storage URL goes to next/image verbatim, and `upsizeEveryOrgLogoUrl` leaves any
    // non-Cloudinary host alone, so the stored path is not rewritten on its way to the row.
    // This is the shape the /image route writes, Center for Humane Technology's real one.
    const original = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://nlwezarmekvpiyifvudk.supabase.co";
    try {
      const stored =
        "https://nlwezarmekvpiyifvudk.supabase.co/storage/v1/object/public/org-logos/d7edbcc7-0d7f-4491-a583-e02dc99eb07c/1787024210253-cht-apple-icon.png";
      renderPicker([org({ image_url: stored })]);

      expect(screen.getByAltText("Center For Humane Technology logo")).toHaveAttribute("src", stored);
    } finally {
      if (original === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = original;
    }
  });

  it("falls back to initials, never to another entity's picture, when there is no logo", () => {
    renderPicker([org({ image_url: null })]);

    expect(screen.queryByAltText(/logo/i)).not.toBeInTheDocument();
    expect(screen.getByText("CF")).toBeInTheDocument();
  });
});
