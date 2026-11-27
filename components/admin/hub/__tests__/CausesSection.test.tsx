// components/admin/hub/__tests__/CausesSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { CausesSection } from "@/components/admin/hub/sections/CausesSection";
import { HUB_COPY } from "@/components/admin/hub/copy";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import type { HubCause, HubCauseOrganization, HubCauses, HubDataSource } from "@/components/admin/hub/types";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
import { toast } from "sonner";

const entity = fixtureFor("nomination").entity;
const PODCAST_ID = entity.podcast!.id;
const PROFILE_ID = entity.speaker!.id;

const org = (id: string, name: string): HubCauseOrganization => ({
  id,
  name,
  website_url: "https://example.org",
  display_description: `${name} programs`,
  is_active: true,
  is_501c3_verified: true,
  total_raised_cents: 0,
  total_backers_count: 0,
});
const ORGS = [org("org-1", "Books for All"), org("org-2", "Code Club"), org("org-3", "Clean Water")];

const cause = (overrides: Partial<HubCause>): HubCause => ({
  id: "cause-1",
  podcast_id: PODCAST_ID,
  nominee_profile_id: PROFILE_ID,
  organization_id: "org-1",
  organization_name_snapshot: "Books for All",
  organization_ein_snapshot: null,
  set_by: null,
  set_by_role: "admin",
  position: 1,
  chosen_by: "speaker",
  created_at: "2026-10-01T00:00:00.000Z",
  updated_at: null,
  organization_eligible: true,
  freeze_active: false,
  committed_pledge_count: 0,
  pledging_closed: false,
  ...overrides,
});

/** The mock source with the four causes methods replaced, so each test states the route's answer. */
function sourceWith(answer: Partial<HubCauses>): HubDataSource & {
  saveCause: jest.Mock;
  removeCause: jest.Mock;
} {
  const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
  return {
    ...base,
    causes: jest.fn(async () => ({
      scope: "nomination" as const,
      causes: [],
      showDefaults: [],
      nominationsWithOwnCauses: 0,
      pledgeEnabled: true,
      ...answer,
    })),
    causeOrganizations: jest.fn(async () => ORGS),
    saveCause: jest.fn(async () => null),
    removeCause: jest.fn(async () => "Beneficiary removed."),
  };
}

function slots() {
  return screen.getAllByTestId("hub-cause-slot");
}

describe("CausesSection", () => {
  beforeEach(() => jest.clearAllMocks());

  it("points to the organizations import when an organization is not in the list", async () => {
    await renderWithHub(<CausesSection />, { kind: "nomination", source: sourceWith({}) });

    const link = await screen.findByRole("link", { name: "Admin, Pledges, Organizations" });
    expect(link).toHaveAttribute("href", "/admin?tab=pledges&pledges=organizations");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText(/import it from every\.org first/i)).toBeInTheDocument();
  });

  it("renders the nomination's three slots from the route: filled, empty, frozen", async () => {
    const source = sourceWith({
      causes: [
        cause({ id: "c1", position: 1, freeze_active: true, committed_pledge_count: 2 }),
        cause({ id: "c3", position: 3, organization_id: "org-3", organization_name_snapshot: "Clean Water", chosen_by: "fans" }),
      ],
    });
    await renderWithHub(<CausesSection />, { kind: "nomination", source });

    await screen.findByText("Books for All");
    expect(slots()).toHaveLength(3);
    const [one, two, three] = slots();
    expect(within(one).getByText("Frozen by 2 pledges")).toBeInTheDocument();
    // Chosen by names the people on THIS nomination, the words a fan reads.
    expect(within(one).getByRole("combobox", { name: "Chosen by, slot 1" })).toHaveDisplayValue("Chosen by Michael Saylor");
    expect(within(two).getByText("Empty")).toBeInTheDocument();
    expect(within(two).getByRole("button", { name: "Add a cause" })).toBeInTheDocument();
    expect(within(three).getByText("Clean Water")).toBeInTheDocument();
    // A frozen cause cannot be removed, and says why; an unfrozen one can.
    expect(within(one).getByRole("button", { name: "Remove Books for All" })).toBeDisabled();
    expect(within(one).getByText(/Pledges name this cause/)).toBeInTheDocument();
    expect(within(three).getByRole("button", { name: "Remove Clean Water" })).toBeEnabled();
  });

  it("adds a cause to an empty slot with that slot, the picked organization and Chosen by", async () => {
    const source = sourceWith({ causes: [cause({ id: "c1", position: 1 })] });
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    await screen.findByText("Books for All");

    const two = slots()[1];
    fireEvent.click(within(two).getByRole("button", { name: "Add a cause" }));
    fireEvent.click(within(within(two).getByRole("listbox", { name: "Organization" })).getByRole("option", { name: /Code Club/ }));
    fireEvent.change(within(two).getByRole("combobox", { name: "Chosen by, slot 2" }), { target: { value: "fans" } });
    fireEvent.click(within(two).getByRole("button", { name: "Save cause" }));

    await waitFor(() =>
      expect(source.saveCause).toHaveBeenCalledWith(entity, { position: 2, organizationId: "org-2", chosenBy: "fans" }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cause added to slot 2."));
  });

  it("does not offer an organization already in another slot", async () => {
    const source = sourceWith({ causes: [cause({ id: "c1", position: 1 })] });
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    await screen.findByText("Books for All");

    const two = slots()[1];
    fireEvent.click(within(two).getByRole("button", { name: "Add a cause" }));
    const list = within(two).getByRole("listbox", { name: "Organization" });
    expect(within(list).queryByRole("option", { name: /Books for All/ })).toBeNull();
    expect(within(list).getByRole("option", { name: /Code Club/ })).toBeInTheDocument();
  });

  it("changes a filled slot's Chosen by, keeping its organization", async () => {
    const source = sourceWith({ causes: [cause({ id: "c1", position: 1, freeze_active: true, committed_pledge_count: 1 })] });
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    await screen.findByText("Books for All");

    // Allowed on a frozen cause: the freeze guards the organization, not the label.
    fireEvent.change(within(slots()[0]).getByRole("combobox", { name: "Chosen by, slot 1" }), { target: { value: "show" } });

    await waitFor(() =>
      expect(source.saveCause).toHaveBeenCalledWith(entity, { position: 1, organizationId: "org-1", chosenBy: "show" }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Chosen by updated."));
  });

  it("shows the route's refusal verbatim and keeps the editor open", async () => {
    const source = sourceWith({ causes: [] });
    const refusal = "That organization is already one of this nomination's beneficiaries, or someone filled this slot a moment ago. Reload and check.";
    source.saveCause.mockRejectedValueOnce(new Error(refusal));
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    await waitFor(() => expect(slots()).toHaveLength(3));

    const one = slots()[0];
    fireEvent.click(within(one).getByRole("button", { name: "Add a cause" }));
    fireEvent.click(within(within(one).getByRole("listbox", { name: "Organization" })).getByRole("option", { name: /Code Club/ }));
    fireEvent.click(within(one).getByRole("button", { name: "Save cause" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(refusal));
    expect(within(slots()[0]).getByRole("button", { name: "Save cause" })).toBeInTheDocument();
  });

  it("removes after an inline confirm, and shows a frozen refusal verbatim", async () => {
    const source = sourceWith({ causes: [cause({ id: "c2", position: 2, organization_id: "org-2", organization_name_snapshot: "Code Club" })] });
    const refusal = "Pledges already name this beneficiary, so it cannot be removed. You can still add others.";
    source.removeCause.mockRejectedValueOnce(new Error(refusal));
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    await screen.findByText("Code Club");

    const two = slots()[1];
    fireEvent.click(within(two).getByRole("button", { name: "Remove Code Club" }));
    expect(source.removeCause).not.toHaveBeenCalled();
    fireEvent.click(within(two).getByRole("button", { name: "Confirm remove Code Club" }));

    await waitFor(() => expect(source.removeCause).toHaveBeenCalledWith(entity, "c2"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(refusal));
  });

  it("says in one line when the show does not take pledges, and still allows setting causes", async () => {
    await renderWithHub(<CausesSection />, { kind: "nomination", source: sourceWith({ pledgeEnabled: false }) });
    expect(await screen.findByText("This show does not take pledges yet, so fans do not see these causes.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add a cause" })).toHaveLength(3);
  });

  it("says so when this nomination is switched off, even on a show that takes pledges", async () => {
    const source = sourceWith({ pledgeEnabled: true });
    await source.saveNominationPledgeOverride(fixtureFor("nomination").entity, false);
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    expect(await screen.findByText("Pledging is off for this nomination, so fans do not see these causes.")).toBeInTheDocument();
  });

  it("drops the show's off notice when this nomination is switched on", async () => {
    const source = sourceWith({ pledgeEnabled: false });
    await source.saveNominationPledgeOverride(fixtureFor("nomination").entity, true);
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    await screen.findAllByRole("button", { name: "Add a cause" });
    await waitFor(() =>
      expect(screen.queryByText("This show does not take pledges yet, so fans do not see these causes.")).not.toBeInTheDocument(),
    );
  });

  it("names the show's causes a nomination with none of its own falls back to", async () => {
    const source = sourceWith({
      causes: [],
      showDefaults: [
        cause({ id: "s1", nominee_profile_id: null, organization_name_snapshot: "Books for All" }),
        cause({ id: "s2", nominee_profile_id: null, position: 2, organization_id: "org-2", organization_name_snapshot: "Code Club" }),
      ],
    });
    await renderWithHub(<CausesSection />, { kind: "nomination", source });
    expect(
      await screen.findByText(
        "This nomination has no causes of its own, so fans see the show's: Books for All, Code Club. Adding one here replaces them on this nomination.",
      ),
    ).toBeInTheDocument();
  });

  it("states a failed read with the reason and a retry, not an empty list", async () => {
    const source = sourceWith({});
    const failure = new Error("Your session has expired. Sign out and sign in again.");
    (source.causes as jest.Mock).mockRejectedValue(failure);
    // The section's error boundary catches the failed read; React logs the caught error (asserted, not printed).
    const errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await renderWithHub(<CausesSection />, { kind: "nomination", source });
      expect(await screen.findByText(/Your session has expired/)).toBeInTheDocument();
      expect(screen.queryAllByTestId("hub-cause-slot")).toHaveLength(0);
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
      expect(errorLog.mock.calls.some((call) => call.includes(failure))).toBe(true);
    } finally {
      errorLog.mockRestore();
    }
  });

  describe("show-wide causes (Brian, 2026-10-08)", () => {
    it("on a podcast, says these apply to every nomination without its own and counts the ones that have them", async () => {
      const source = sourceWith({
        scope: "show",
        causes: [cause({ id: "s1", nominee_profile_id: null, chosen_by: "show" })],
        nominationsWithOwnCauses: 2,
      });
      await renderWithHub(<CausesSection />, { kind: "podcast", source });

      expect(await screen.findByText(HUB_COPY.causes.showHint)).toBeInTheDocument();
      expect(await screen.findByText(HUB_COPY.causes.showOverrides(2))).toBeInTheDocument();
      expect(await screen.findByText("Books for All")).toBeInTheDocument();
    });

    it("on a nomination with its own causes, offers to fall back to the show's and removes every own cause", async () => {
      const source = sourceWith({
        causes: [cause({ id: "c1", position: 1 }), cause({ id: "c2", position: 2, organization_id: "org-2", organization_name_snapshot: "Code Club" })],
        showDefaults: [cause({ id: "s1", nominee_profile_id: null, organization_id: "org-3", organization_name_snapshot: "Clean Water" })],
      });
      await renderWithHub(<CausesSection />, { kind: "nomination", source });

      fireEvent.click(await screen.findByRole("button", { name: HUB_COPY.causes.useShow }));

      await waitFor(() => expect(source.removeCause).toHaveBeenCalledTimes(2));
      expect(source.removeCause.mock.calls.map((call) => call[1])).toEqual(["c1", "c2"]);
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith(HUB_COPY.causes.usingShow));
    });

    it("does not offer the fallback when the show has no causes of its own", async () => {
      const source = sourceWith({ causes: [cause({ id: "c1" })], showDefaults: [] });
      await renderWithHub(<CausesSection />, { kind: "nomination", source });
      await screen.findByText("Books for All");
      expect(screen.queryByRole("button", { name: HUB_COPY.causes.useShow })).toBeNull();
    });

    it("stops at the first refusal and shows the route's sentence", async () => {
      const source = sourceWith({
        causes: [cause({ id: "c1" }), cause({ id: "c2", position: 2, organization_id: "org-2" })],
        showDefaults: [cause({ id: "s1", nominee_profile_id: null })],
      });
      source.removeCause.mockRejectedValueOnce(new Error("Pledges name this cause, so it cannot be removed."));
      await renderWithHub(<CausesSection />, { kind: "nomination", source });

      fireEvent.click(await screen.findByRole("button", { name: HUB_COPY.causes.useShow }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Pledges name this cause, so it cannot be removed."));
      expect(source.removeCause).toHaveBeenCalledTimes(1);
    });
  });
});
