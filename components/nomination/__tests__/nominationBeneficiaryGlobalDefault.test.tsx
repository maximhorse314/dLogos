import { render, screen } from "@testing-library/react";
import { NominationBeneficiaryCard } from "@/components/nomination/NominationBeneficiaryCard";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/components/nomination/nominationPledgeCopy";
import type { NominationBeneficiary } from "@/components/podcast/pledging/useNominationBeneficiary";

/**
 * A GLOBAL DEFAULT READS IDENTICALLY TO AN ADMIN ASSIGNMENT, and that is the point.
 *
 * The card's provenance line is driven by `set_by_role` alone, and the global default
 * carries `admin` because dLogos chose it -- so a fan sees "Chosen by dLogos" whether
 * an operator typed the assignment or the platform default supplied it. Both are true
 * sentences about the same decision-maker.
 *
 * What must NEVER happen is the card claiming the SHOW chose it. `podcaster` is a
 * statement about the host, and no host is involved in a platform-wide default.
 *
 * The card also does not read `assignment_id`, which is null until the first pledge
 * materializes the row -- pinned here so a later edit cannot make the card depend on
 * an id the global tier legitimately has not got yet.
 */

const CHT: NominationBeneficiary = {
  organization: {
    id: "d7edbcc7-0d7f-4491-a583-e02dc99eb07c",
    name: "Center For Humane Technology",
    ein: "823492182",
    website_url: "https://humanetech.com",
    display_description:
      "Center For Humane Technology is a nonprofit organization focused on science and technology.",
    image_url: null,
  },
  // No assignment row yet: this nomination is resolving through the global default.
  assignment_id: null,
  set_by_role: "admin",
};

describe("the beneficiary card on a globally-defaulted nomination", () => {
  it("names the organization and says dLogos chose it", () => {
    render(<NominationBeneficiaryCard beneficiary={CHT} />);

    expect(screen.getByText("Center For Humane Technology")).toBeInTheDocument();
    expect(screen.getByText(COPY.beneficiaryByAdmin)).toBeInTheDocument();
    expect(screen.getByText(COPY.beneficiaryEyebrow)).toBeInTheDocument();
    /* The registration line replaced the mechanism line: the card's trust anchor is the EIN,
       and "receives the earmarked portion" now lives only in How pledging works. */
    expect(screen.getByText(COPY.beneficiaryRegistration("82-3492182"))).toBeInTheDocument();
  });

  it("never claims the show chose it", () => {
    render(<NominationBeneficiaryCard beneficiary={CHT} />);

    expect(screen.queryByText(COPY.beneficiaryByShow)).not.toBeInTheDocument();
  });

  /**
   * Byte-for-byte the same card as one backed by a real assignment row. If these two
   * renders ever diverge, a fan can tell which tier answered -- which is a distinction
   * about our configuration, not about where their money goes.
   */
  it("renders identically to the same organization backed by an assignment row", () => {
    const viaDefault = render(<NominationBeneficiaryCard beneficiary={CHT} />);
    const defaultHtml = viaDefault.container.innerHTML;
    viaDefault.unmount();

    const viaAssignment = render(
      <NominationBeneficiaryCard
        beneficiary={{ ...CHT, assignment_id: "00000000-0000-4000-8000-0000000002a1" }}
      />
    );

    expect(viaAssignment.container.innerHTML).toBe(defaultHtml);
  });

  /** No logo on every.org for this org, so the card must fall back rather than break. */
  it("falls back to initials when the organization has no logo", () => {
    render(<NominationBeneficiaryCard beneficiary={CHT} />);

    expect(screen.getByLabelText("Center For Humane Technology")).toHaveTextContent("CF");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
