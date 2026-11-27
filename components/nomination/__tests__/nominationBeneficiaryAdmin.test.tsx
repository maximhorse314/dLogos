// THE ADMIN'S INLINE BENEFICIARY CONTROL, asserted on the three properties that are rules
// rather than layout:
//
//   1. It is ADMIN-ONLY. A fan reading the Pledges section is handed nothing new, on either the
//      assigned card or the unassigned nomination.
//   2. A FROZEN nomination says so instead of offering a control the database will refuse.
//   3. Saving goes through the EXISTING admin route hook with the nomination's own key -- never
//      the show-level default, which is a different decision and stays in the admin pane.
//
// The two section reads are mocked for the same reason the sibling surface suite mocks them:
// these are assertions about what each STATE renders.
const mockData = jest.fn();
jest.mock("@/components/nomination/useNominationPledgeData", () => ({
  useNominationPledgeData: (...args: unknown[]) => mockData(...args),
}));

const mockBeneficiary = jest.fn();
jest.mock("@/components/podcast/pledging/useNominationBeneficiary", () => ({
  useNominationBeneficiary: (...args: unknown[]) => mockBeneficiary(...args),
}));

const mockAssign = jest.fn();
const mockOrganizations = jest.fn();
// `freezeActive` is the SERVER's answer (the trigger's predicate plus the non-production
// override). `null` means the read has not answered, which is what makes the section fall
// back to its own conservative pledge-count prediction rather than rendering "unlocked".
const mockFreezeActive = jest.fn<boolean | null, []>();
const mockAdminBeneficiariesArgs = jest.fn();
jest.mock("@/hooks/usePledges", () => ({
  useVerifiedOrganizations: (...args: unknown[]) => mockOrganizations(...args),
  useAdminBeneficiaries: (...args: unknown[]) => {
    mockAdminBeneficiariesArgs(...args);
    return {
      assignments: [],
      freezeOverrideActive: false,
      environment: "testnet",
      freezeActive: mockFreezeActive(),
      isLoading: false,
      error: null,
      assign: mockAssign,
      mutate: jest.fn(),
    };
  },
}));

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NominationPledgesSection } from "../NominationPledgesSection";
import { BENEFICIARY_ADMIN_COPY } from "../NominationBeneficiaryAdminControl";
import type { VerifiedOrganization } from "@/interfaces/pledge";

const SECTION_PROPS = {
  podcastId: "11111111-1111-4111-8111-111111111111",
  nomineeProfileId: "22222222-2222-4222-8222-222222222222",
  nomineeName: "Ada Lovelace",
  pledgeEnabled: true,
  pledgeFlowReady: true,
};

function stats(over: Record<string, number> = {}) {
  return {
    stats: {
      total_amount_cents: 0,
      pledge_count: 0,
      unique_backers: 0,
      private_backer_count: 0,
      ...over,
    },
    board: { entries: [], named_backer_count: 0 },
    isLoading: false,
    isError: false,
    myPledgeCents: 0,
    privateBackerCount: 0,
    allBackersPrivate: false,
  };
}

function readyBeneficiary() {
  return {
    status: "ready" as const,
    beneficiary: {
      assignment_id: "assign-1",
      set_by_role: "admin" as const,
      organization: {
        id: "org-1",
        name: "Girls Who Code",
        ein: "12-3456789",
        image_url: null,
        website_url: "https://example.org",
        display_description: "Closing the gender gap in technology.",
      },
    },
  };
}

const organization = (over: Partial<VerifiedOrganization> = {}): VerifiedOrganization => ({
  id: "org-2",
  name: "Books for All",
  website_url: "https://example.org",
  display_description: "Literacy programs",
  ein: "98-7654321",
  is_active: true,
  is_501c3_verified: true,
  total_raised_cents: 0,
  total_backers_count: 0,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockData.mockReturnValue(stats());
  mockFreezeActive.mockReturnValue(null);
  mockBeneficiary.mockReturnValue(readyBeneficiary());
  mockAssign.mockResolvedValue({ created: false, assignment: {} });
  mockOrganizations.mockReturnValue({
    organizations: [organization(), organization({ id: "org-3", name: "Inactive Recipient", is_active: false })],
    isLoading: false,
    error: null,
    updateOrganization: jest.fn(),
    importFromEveryOrg: jest.fn(),
    mutate: jest.fn(),
  });
});

describe("the admin's inline beneficiary control", () => {
  describe("is admin-only", () => {
    it("offers a fan nothing on an assigned nomination", () => {
      render(<NominationPledgesSection {...SECTION_PROPS} />);

      expect(screen.getByText("Girls Who Code")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: BENEFICIARY_ADMIN_COPY.change })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: BENEFICIARY_ADMIN_COPY.set })).not.toBeInTheDocument();
    });

    /**
     * The unassigned state is the one a fan is told NOTHING about (absence is not a claim), so
     * the admin slot must not leak the fact that this nomination has no recipient.
     */
    it("offers a fan nothing on an unassigned nomination", () => {
      mockBeneficiary.mockReturnValue({ status: "unconfigured", message: "no beneficiary" });
      const { container } = render(<NominationPledgesSection {...SECTION_PROPS} />);

      expect(container.querySelector("[data-beneficiary-admin-slot]")).toBeNull();
      expect(screen.queryByRole("button", { name: BENEFICIARY_ADMIN_COPY.set })).not.toBeInTheDocument();
    });

    it("offers an admin a change on the card that names the organization", () => {
      const { container } = render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      const card = container.querySelector("[data-pledge-beneficiary]")!;
      expect(card).toContainElement(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change }));
    });

    /** No card exists in this state, so the control gets its own slot rather than going missing. */
    it("offers an admin a way to set the first recipient", () => {
      mockBeneficiary.mockReturnValue({ status: "unconfigured", message: "no beneficiary" });
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      expect(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.set })).toBeInTheDocument();
    });
  });

  /**
   * D9. The database refuses once a committed pledge names the assignment, and the section
   * already knows a confirmed pledge exists. Rendering a live control that fails on submit
   * teaches an operator nothing, so the reason is stated up front.
   */
  describe("the freeze", () => {
    it("disables the control and says why when the server reports the freeze active", () => {
      mockFreezeActive.mockReturnValue(true);
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      expect(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change })).toBeDisabled();
      expect(screen.getByText(BENEFICIARY_ADMIN_COPY.frozen)).toBeInTheDocument();
    });

    /**
     * THE ONE THE OVERRIDE EXISTS FOR. Committed pledges are still there and the section's
     * own stats still count them; the server has decided this non-production database lets
     * the assignment move anyway. A client-side prediction cannot see that config row, so
     * before this the toggle would have unlocked the trigger and left the control disabled,
     * explaining a lock that no longer existed.
     */
    it("unlocks the control when the server reports the freeze lifted, pledges and all", () => {
      mockData.mockReturnValue(
        stats({ total_amount_cents: 12500, pledge_count: 3, unique_backers: 3 })
      );
      mockFreezeActive.mockReturnValue(false);
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      expect(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change })).toBeEnabled();
      expect(screen.queryByText(BENEFICIARY_ADMIN_COPY.frozen)).not.toBeInTheDocument();
    });

    /**
     * An unanswered read must never render as unlocked, so it falls back to the section's own
     * one-directional prediction: confirmed pledges are a strict subset of the trigger's
     * `NOT IN ('pending','failed')`, so a true there is always right.
     */
    it("falls back to its own pledge count while the server read has not answered", () => {
      mockData.mockReturnValue(
        stats({ total_amount_cents: 12500, pledge_count: 3, unique_backers: 3 })
      );
      mockFreezeActive.mockReturnValue(null);
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      expect(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change })).toBeDisabled();
    });

    /**
     * A fan holds an access token too, so the admin read must not be reachable from the
     * section. It lives in the CONTROL, which mounts for admins only -- if it moved up into
     * the section, every fan's nomination page would fire an admin request and take a 403.
     */
    it("fires no admin read at all for a fan", () => {
      render(<NominationPledgesSection {...SECTION_PROPS} />);

      expect(mockAdminBeneficiariesArgs).not.toHaveBeenCalled();
    });

    it("asks the server about THIS nomination, both ids, for an admin", () => {
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      expect(mockAdminBeneficiariesArgs).toHaveBeenCalledWith(
        SECTION_PROPS.podcastId,
        SECTION_PROPS.nomineeProfileId
      );
    });

    /**
     * The server's answer is a read, not a promise: the state can change between it and the
     * write, so the route's own 409 sentence is what a reader sees when it does.
     */
    it("reports the route's refusal verbatim when the freeze only shows up on save", async () => {
      mockAssign.mockRejectedValue(
        new Error(
          "This nomination already has pledges, so its recipient is fixed. Close pledging for the nomination instead."
        )
      );
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change }));
      fireEvent.click(await screen.findByRole("option", { name: /Books for All/ }));
      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.save }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        /already has pledges, so its recipient is fixed/i
      );
    });
  });

  describe("saving", () => {
    it("assigns through the admin route hook with the nomination's own key", async () => {
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change }));
      fireEvent.click(await screen.findByRole("option", { name: /Books for All/ }));
      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.save }));

      await waitFor(() =>
        expect(mockAssign).toHaveBeenCalledWith({
          podcast_id: SECTION_PROPS.podcastId,
          // NEVER null: a null nominee is the SHOW-LEVEL default, which would silently
          // repoint every other nomination on the podcast.
          nominee_profile_id: SECTION_PROPS.nomineeProfileId,
          organization_id: "org-2",
        })
      );
    });

    /** The resolver refuses these, so an operator must not be able to file one. */
    it("never offers an ineligible organization", async () => {
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);

      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change }));
      expect(await screen.findByRole("option", { name: /Books for All/ })).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: /Inactive Recipient/ })).not.toBeInTheDocument();
    });

    /** The card is re-read rather than patched, so it cannot claim a change the server refused. */
    it("re-reads the beneficiary after a save instead of reloading the page", async () => {
      render(<NominationPledgesSection {...SECTION_PROPS} isAdmin />);
      const tokenBefore = mockBeneficiary.mock.calls.at(-1)?.[0]?.reloadToken ?? 0;

      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.change }));
      fireEvent.click(await screen.findByRole("option", { name: /Books for All/ }));
      fireEvent.click(screen.getByRole("button", { name: BENEFICIARY_ADMIN_COPY.save }));

      await waitFor(() =>
        expect(mockBeneficiary.mock.calls.at(-1)?.[0]?.reloadToken).toBeGreaterThan(tokenBefore)
      );
    });
  });
});
