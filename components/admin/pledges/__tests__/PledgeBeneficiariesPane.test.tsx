jest.mock("@/hooks/usePledges", () => ({
  useAdminBeneficiaries: jest.fn(),
  useAdminPledgeSettings: jest.fn(),
  // Close and re-open are one pair of actions on one fact table, so the pane reaches into
  // the queue hook for the second half rather than growing a third mutation of its own.
  usePledgeAdminQueue: jest.fn(),
}));

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import {
  useAdminBeneficiaries,
  useAdminPledgeSettings,
  usePledgeAdminQueue,
} from "@/hooks/usePledges";
import { PledgeBeneficiariesPane } from "@/components/admin/pledges/PledgeBeneficiariesPane";
import type { VerifiedOrganization } from "@/interfaces/pledge";
import { createMockHubSearchSource } from "@/components/admin/hub/data/mockSearch";
import { createLiveHubSearchSource } from "@/components/admin/hub/data/liveSearch";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

/** The hub's fixtures: The Joe Rogan Experience, Michael Saylor, and Saylor on JRE. */
const JRE_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const SAYLOR_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const searchSource = createMockHubSearchSource(HUB_FIXTURES);

/** Type into the pane's target search and pick the row named `name`. */
async function pickTarget(kindTab: "Nominations" | "Podcasts", query: string, name: string) {
  fireEvent.click(screen.getByRole("tab", { name: kindTab }));
  fireEvent.change(screen.getByPlaceholderText("Search a speaker, show or nomination"), {
    target: { value: query },
  });
  const hit = await screen.findByText(name);
  fireEvent.click(hit.closest("button")!);
}

function pickOrganizationAndAssign() {
  fireEvent.click(
    within(screen.getByRole("listbox", { name: "Organization" })).getByRole("option", {
      name: /Books for All/,
    })
  );
  fireEvent.click(screen.getByRole("button", { name: "Assign beneficiary" }));
}

const mockUseAdminBeneficiaries = useAdminBeneficiaries as jest.MockedFunction<
  typeof useAdminBeneficiaries
>;
const mockUseAdminPledgeSettings = useAdminPledgeSettings as jest.MockedFunction<
  typeof useAdminPledgeSettings
>;
const setDefaultOrganization = jest.fn();
const mockUsePledgeAdminQueue = usePledgeAdminQueue as jest.MockedFunction<
  typeof usePledgeAdminQueue
>;
const reopenPledging = jest.fn();

function withGlobalDefault(
  organization: { id: string; name: string; ein: string | null; eligible: boolean } | null,
  overrides: { default_organization_id?: string | null } = {}
) {
  mockUseAdminPledgeSettings.mockReturnValue({
    settings: {
      environment: "testnet",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: true,
      default_organization_id:
        overrides.default_organization_id !== undefined
          ? overrides.default_organization_id
          : organization?.id ?? null,
      default_organization: organization,
      pledge_saving_enabled: true,
      pledge_charging_enabled: false,
      pledge_enabled_by_default: false,
    },
    isLoading: false,
    error: null,
    setBeneficiaryFreezeOverride: jest.fn(),
    setDefaultOrganization,
    setSavingEnabled: jest.fn(),
    setEnabledByDefault: jest.fn(),
  });
}

const organization = (overrides: Partial<VerifiedOrganization>): VerifiedOrganization => ({
  id: "org-1",
  name: "Books for All",
  website_url: "https://example.org",
  display_description: "Literacy programs",
  is_active: true,
  is_501c3_verified: true,
  total_raised_cents: 0,
  total_backers_count: 0,
  ...overrides,
});

describe("PledgeBeneficiariesPane", () => {
  const assign = jest.fn();
  const remove = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    assign.mockResolvedValue({ created: true, assignment: {} });
    reopenPledging.mockResolvedValue({
      nomination_key: "",
      closure: "reopened",
      closure_id: "closure-1",
      pledge_saving_enabled: true,
    });
    mockUsePledgeAdminQueue.mockReturnValue({ reopenPledging } as unknown as ReturnType<
      typeof usePledgeAdminQueue
    >);
    withGlobalDefault(null);
    mockUseAdminBeneficiaries.mockReturnValue({
      assignments: [
        {
          id: "assignment-1",
          podcast_id: "11111111-1111-4111-8111-111111111111",
          nominee_profile_id: "22222222-2222-4222-8222-222222222222",
          organization_id: "org-1",
          organization_name_snapshot: "Books for All",
          organization_ein_snapshot: "12-3456789",
          set_by: null,
          set_by_role: "admin",
          created_at: "2026-08-13T00:00:00.000Z",
          updated_at: null,
          organization_eligible: true,
          freeze_active: false,
          committed_pledge_count: 0,
          pledging_closed: false,
        },
      ],
      freezeOverrideActive: false,
      environment: "testnet",
      freezeActive: null,
      isLoading: false,
      error: null,
      assign,
      remove,
      mutate: jest.fn(),
    });
  });

  /** Every render in this suite reads the SERVER's freeze fields, never a client count. */
  function withRow(overrides: Record<string, unknown>, top: Record<string, unknown> = {}) {
    const current = mockUseAdminBeneficiaries.mock.results[0]?.value;
    const base = current ?? mockUseAdminBeneficiaries();
    mockUseAdminBeneficiaries.mockReturnValue({
      ...base,
      assignments: [{ ...base.assignments[0], ...overrides }],
      ...top,
    });
  }

  /**
   * THE TARGET IS PICKED, NOT TYPED. The form used to take a raw podcast UUID and a raw
   * nominee UUID; it now reuses the hub's entity search (the same endpoints as cmd+k).
   * Picking a SHOW is the show-level default every nomination on it falls back to, which
   * the blank nominee field used to mean.
   */
  it("picking a show assigns the show-level default (nominee null)", async () => {
    render(<PledgeBeneficiariesPane organizations={[organization({})]} searchSource={searchSource} />);

    await pickTarget("Podcasts", "rogan", "The Joe Rogan Experience");
    expect(screen.getByText(/Default for every nomination on this show/)).toBeInTheDocument();
    pickOrganizationAndAssign();

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith({
        podcast_id: JRE_ID,
        nominee_profile_id: null,
        organization_id: "org-1",
        // The form's defaults: slot 1 (the primary), chosen by dLogos.
        position: 1,
        chosen_by: "dlogos",
      })
    );
  });

  it("picking a nomination assigns its podcast id and nominee profile id", async () => {
    render(<PledgeBeneficiariesPane organizations={[organization({})]} searchSource={searchSource} />);

    await pickTarget("Nominations", "saylor", "Michael Saylor on The Joe Rogan Experience");
    expect(screen.getByText("Causes for this nomination only.")).toBeInTheDocument();
    pickOrganizationAndAssign();

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith(
        expect.objectContaining({ podcast_id: JRE_ID, nominee_profile_id: SAYLOR_ID, organization_id: "org-1" })
      )
    );
  });

  /**
   * An X-less nominee has no handle, so the pick must carry the PROFILE id. Driven through
   * the LIVE search source over a mocked nominations endpoint, so the real row mapping is
   * what is under test.
   */
  it("resolves an X-less nominee to its profile id, never a handle", async () => {
    const X_LESS_ID = "44444444-4444-4444-8444-444444444444";
    const originalFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [
          {
            id: `${JRE_ID}:${X_LESS_ID}`,
            podcast_id: JRE_ID,
            podcast_name: "The Joe Rogan Experience",
            podcast_slug: "the-joe-rogan-experience-684639a4",
            podcast_image_url: null,
            x_handle: null,
            speaker_slug: "jamie-lee-curtis-1a2b3c",
            speaker_name: "Jamie Lee Curtis",
            speaker_image_url: null,
            href: "/podcasts/the-joe-rogan-experience-684639a4/guests/jamie-lee-curtis-1a2b3c",
          },
        ],
      }),
    })) as unknown as typeof fetch;
    try {
      render(
        <PledgeBeneficiariesPane organizations={[organization({})]} searchSource={createLiveHubSearchSource()} />
      );
      await pickTarget("Nominations", "jamie", "Jamie Lee Curtis on The Joe Rogan Experience");
      pickOrganizationAndAssign();

      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith(
          expect.objectContaining({ podcast_id: JRE_ID, nominee_profile_id: X_LESS_ID })
        )
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  it("shows the picked target's current slots before saving, and only that target's", async () => {
    withRow({ podcast_id: JRE_ID, nominee_profile_id: SAYLOR_ID, position: 2 });
    render(<PledgeBeneficiariesPane organizations={[organization({})]} searchSource={searchSource} />);

    expect(screen.queryByRole("region", { name: "Current causes" })).toBeNull();
    await pickTarget("Nominations", "saylor", "Michael Saylor on The Joe Rogan Experience");

    const current = screen.getByRole("region", { name: "Current causes" });
    const slots = within(current).getAllByTestId("hub-cause-slot");
    expect(slots).toHaveLength(3);
    expect(within(slots[1]).getByText("Books for All")).toBeInTheDocument();
    expect(within(slots[0]).getByText("Empty")).toBeInTheDocument();

    // The show's own default holds none of this nomination's rows.
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    await pickTarget("Podcasts", "rogan", "The Joe Rogan Experience");
    const showSlots = within(screen.getByRole("region", { name: "Current causes" })).getAllByTestId("hub-cause-slot");
    expect(showSlots.every((slot) => within(slot).queryByText("Empty"))).toBe(true);
  });

  it("refuses to assign before a target is picked, and says so", async () => {
    const { toast } = jest.requireMock("sonner") as { toast: { error: jest.Mock } };
    render(<PledgeBeneficiariesPane organizations={[organization({})]} searchSource={searchSource} />);
    pickOrganizationAndAssign();
    expect(toast.error).toHaveBeenCalledWith("Pick a nomination or a show first.");
    expect(assign).not.toHaveBeenCalled();
  });

  /**
   * The pane renders the ROUTE's `freeze_active`, not a count it derived itself. A second
   * predictor here cannot see the non-production override, so it would claim a lock that
   * an admin had already lifted.
   */
  it("badges a row as frozen on the server's answer, with the pledge count as context", () => {
    withRow({ freeze_active: true, committed_pledge_count: 2 });
    render(<PledgeBeneficiariesPane organizations={[organization({})]} />);

    expect(screen.getByText("Frozen by 2 pledges")).toBeInTheDocument();
  });

  it("says out loud when pledges name an assignment the freeze is NOT holding", () => {
    withRow({ freeze_active: false, committed_pledge_count: 2 }, { freezeOverrideActive: true });
    const { container } = render(<PledgeBeneficiariesPane organizations={[organization({})]} />);

    expect(screen.getByText("Named by 2 pledges, unlocked")).toBeInTheDocument();
    // And the pane says WHY, once, rather than leaving an operator to notice the absence
    // of a badge they had no reason to expect.
    expect(container.querySelector("[data-beneficiary-freeze-override]")).not.toBeNull();
  });

  it("carries no freeze notice at all while the freeze is doing its job", () => {
    withRow({ freeze_active: false, committed_pledge_count: 0 });
    const { container } = render(<PledgeBeneficiariesPane organizations={[organization({})]} />);

    expect(container.querySelector("[data-beneficiary-frozen]")).toBeNull();
    expect(container.querySelector("[data-beneficiary-freeze-override]")).toBeNull();
  });

  it("never offers an ineligible organization for assignment", () => {
    render(
      <PledgeBeneficiariesPane
        organizations={[
          organization({}),
          organization({ id: "org-2", name: "Inactive Recipient", is_active: false }),
        ]}
      />
    );

    expect(screen.queryByRole("option", { name: "Inactive Recipient" })).not.toBeInTheDocument();
    expect(screen.getByText(/1 organization is not offered here/i)).toBeInTheDocument();
  });

  /**
   * THE GLOBAL DEFAULT IS STATED HERE BECAUSE IT APPEARS NOWHERE ELSE.
   *
   * A nomination resolving through it has no assignment row until its first pledge
   * materializes one, so it is in none of the lists below. Without this line an
   * operator reading a short list would conclude those nominations cannot take
   * pledges, which is the opposite of the truth.
   */
  describe("global default", () => {
    it("names the global default and what it applies to", () => {
      withGlobalDefault({
        id: "org-cht",
        name: "Center For Humane Technology",
        ein: "823492182",
        eligible: true,
      });
      const { container } = render(
        <PledgeBeneficiariesPane organizations={[organization({})]} />
      );

      expect(container.querySelector("[data-beneficiary-global-default]")?.textContent).toBe(
        "Global default: Center For Humane Technology — applies wherever nothing more specific is set."
      );
    });

    it("says there is no default rather than leaving the line blank", () => {
      withGlobalDefault(null);
      const { container } = render(
        <PledgeBeneficiariesPane organizations={[organization({})]} />
      );

      expect(container.querySelector("[data-beneficiary-global-default]")?.textContent).toMatch(
        /No global default is set/i
      );
    });

    /**
     * The resolver IGNORES an ineligible default, fail-safe and completely silently.
     * This pane is the only place that silence is broken.
     */
    it("warns when the configured default no longer qualifies", () => {
      withGlobalDefault({
        id: "org-cht",
        name: "Center For Humane Technology",
        ein: "823492182",
        eligible: false,
      });
      render(<PledgeBeneficiariesPane organizations={[organization({})]} />);

      expect(screen.getByText(/the resolver ignores it/i)).toBeInTheDocument();
    });

    it("saves a new default through the settings route", async () => {
      setDefaultOrganization.mockResolvedValue({
        default_organization_id: "org-1",
        default_organization: { id: "org-1", name: "Books for All", ein: null, eligible: true },
      });
      withGlobalDefault(null);
      render(<PledgeBeneficiariesPane organizations={[organization({})]} />);

      fireEvent.click(
        within(screen.getByRole("listbox", { name: "Default organization" })).getByRole("option", {
          name: /Books for All/,
        })
      );
      fireEvent.click(screen.getByRole("button", { name: "Save global default" }));

      await waitFor(() => expect(setDefaultOrganization).toHaveBeenCalledWith("org-1"));
    });

    /**
     * Clear sets the draft and saves in one handler. Reading the selection off state
     * there would save the value from the render BEFORE the click, i.e. clear would
     * re-save whatever was already chosen.
     */
    it("clears the default with null rather than re-saving the current selection", async () => {
      setDefaultOrganization.mockResolvedValue({
        default_organization_id: null,
        default_organization: null,
      });
      withGlobalDefault({
        id: "org-1",
        name: "Books for All",
        ein: null,
        eligible: true,
      });
      render(<PledgeBeneficiariesPane organizations={[organization({})]} />);

      fireEvent.click(screen.getByRole("button", { name: "Clear" }));

      await waitFor(() => expect(setDefaultOrganization).toHaveBeenCalledWith(null));
    });
  });

  /**
   * RE-OPEN IS THE LAST STEP OF THE CORRECTION PATH (close -> re-assign -> re-open) and it
   * lives on this row rather than beside Close, because a closed nomination has no standing
   * pledges and has therefore dropped out of the Episodes queue where Close is triggered.
   */
  it("offers re-open only on a nomination an admin closed", async () => {
    withRow({ pledging_closed: false });
    const { rerender } = render(<PledgeBeneficiariesPane organizations={[organization({})]} />);
    expect(screen.queryByRole("button", { name: /re-open pledging/i })).not.toBeInTheDocument();

    withRow({ pledging_closed: true });
    rerender(<PledgeBeneficiariesPane organizations={[organization({})]} />);
    expect(screen.getByRole("button", { name: /re-open pledging/i })).toBeInTheDocument();
  });

  /**
   * IT ASKS FIRST, and the sentence it asks with is the one about what re-opening does NOT
   * do. An admin who expects the revoked pledges back would read a successful re-open as
   * "the nomination is as it was" and wait for a pot that is now empty.
   */
  it("confirms before re-opening, naming what it does not restore", async () => {
    withRow({ pledging_closed: true });
    const confirmSpy = jest.spyOn(window, "confirm").mockReturnValue(false);
    jest.spyOn(window, "prompt").mockReturnValue(null);

    render(<PledgeBeneficiariesPane organizations={[organization({})]} />);
    fireEvent.click(screen.getByRole("button", { name: /re-open pledging/i }));

    expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/STAY revoked/));
    expect(reopenPledging).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("re-opens through the admin route, keyed the way the route parses it", async () => {
    withRow({ pledging_closed: true });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    jest.spyOn(window, "prompt").mockReturnValue("  recipient corrected  ");

    render(<PledgeBeneficiariesPane organizations={[organization({})]} />);
    fireEvent.click(screen.getByRole("button", { name: /re-open pledging/i }));

    await waitFor(() =>
      expect(reopenPledging).toHaveBeenCalledWith(
        "11111111-1111-4111-8111-111111111111::22222222-2222-4222-8222-222222222222",
        "recipient corrected"
      )
    );
  });

  // A show-level row has no nominee, and the route reads `general` back as NULL.
  it("re-opens a show-level row through the general key", async () => {
    withRow({ pledging_closed: true, nominee_profile_id: null });
    jest.spyOn(window, "confirm").mockReturnValue(true);
    jest.spyOn(window, "prompt").mockReturnValue("");

    render(<PledgeBeneficiariesPane organizations={[organization({})]} />);
    fireEvent.click(screen.getByRole("button", { name: /re-open pledging/i }));

    await waitFor(() =>
      expect(reopenPledging).toHaveBeenCalledWith(
        "11111111-1111-4111-8111-111111111111::general",
        null
      )
    );
  });
});
