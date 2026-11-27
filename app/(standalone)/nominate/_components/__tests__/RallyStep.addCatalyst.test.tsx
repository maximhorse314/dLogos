/**
 * The "Tag key catalysts" row's + (BLD-2573): the slot the server gate fills (AddCatalystGate), the new
 * pill shown at once and tagged, rolled back with the server's sentence when the add fails.
 */
import React from "react";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderRally as renderRallyStep } from "./rallyHarness";
import { AddCatalystButton } from "@/app/_shared/share/AddCatalyst";
import type { Payoff } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";
import type { TagCatalyst } from "@/lib/nominate/liveData";

const shareArgs: { current: { text?: string } | null } = { current: null };
// ViewerProvider imports the viewer's Server Action module, whose session read awaits `connection()`; jsdom cannot load `next/server`.
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/share/ShareImageCarousel", () => ({ ShareImageCarousel: () => <div data-testid="rally-card" /> }));
jest.mock("next/navigation", () => jest.requireActual("./rallyMocks").navigationMock);
jest.mock("@/app/_shared/share/useCatalystResearch", () => jest.requireActual("./rallyMocks").catalystResearchMock);
jest.mock("@/hooks/useShare", () => ({
  useShare: (args: { text?: string }) => {
    shareArgs.current = args;
    return { share: jest.fn(), copied: false, canNativeShare: false };
  },
}));
jest.mock("../PairChip", () => ({ PairChip: () => <div data-testid="pair-chip" /> }));
const addCatalystAction = jest.fn();
const removeAddedCatalystAction = jest.fn();
jest.mock("@/app/_shared/share/catalystActions", () => ({
  addCatalystAction: (...a: unknown[]) => addCatalystAction(...a),
  removeAddedCatalystAction: (...a: unknown[]) => removeAddedCatalystAction(...a),
}));
const fanAccessToken = jest.fn();
jest.mock("@/app/_shared/lib/fanAccessToken", () => ({ fanAccessToken: () => fanAccessToken() }));
const toast = { success: jest.fn(), error: jest.fn() };
jest.mock("sonner", () => ({ toast }));
jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));
import { noteFlowWrite } from "../islands/flowExit";

const speaker: Speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
  openCount: 1,
  totalVotes: 20,
};
const show: Show = { key: "dwarkesh", slug: "dwarkesh", id: "00000000-0000-4000-8000-000000000001", name: "Dwarkesh Podcast", imageUrl: "", totals: { nominations: 10, votes: 200 }, domains: [] };
const payoff: Payoff = { kind: "join", headline: "h", pill: "p", line: "l", votes: 20, yourVote: 21, href: "/podcasts/dwarkesh/guests/demis-hassabis" };
const pete: TagCatalyst = { id: "c1", name: "Pete Rizzo", handle: "pete_rizzo_", imageUrl: "", bio: "", followers: null, descriptor: "", reason: "", profileSlug: "pete-rizzo" };
const pair = { podcastId: show.id as string, nominee: speaker.slug as string };
const mayaRow = { id: "c9", name: "Maya Test", image_url: null, descriptor: null, comment: null, profile: { id: "p9", slug: "maya-test", first_name: "Maya", last_name: "Test", x_handle: "@mayatest", image_url: null, bio: null, x_follower_count: 12 } };

/** `gated`: what the server gate streams for a viewer it lets through (the button), else nothing. */
function renderRally(gated = true) {
  // The pair the + adds to is the step's own (`pairCatalystRef(speaker, show)`, stubbed in rallyMocks): `pair` above.
  renderRallyStep({ speaker, show, payoff, catalysts: [pete], addCatalyst: gated ? <AddCatalystButton /> : null });
}

async function addHandle(handle: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Add someone to tag" }));
  fireEvent.change(screen.getByLabelText(/Their X handle/), { target: { value: handle } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
}

beforeEach(() => {
  jest.clearAllMocks();
  fanAccessToken.mockResolvedValue("token");
});

describe("adding a catalyst from the rally step", () => {
  it("shows no + when the gate sends none, and asks nothing in the browser", async () => {
    renderRally(false);
    expect(screen.queryByRole("button", { name: "Add someone to tag" })).toBeNull();
    expect(screen.getByRole("button", { name: "@pete_rizzo_" })).toBeInTheDocument();
    expect(fanAccessToken).not.toHaveBeenCalled();
  });

  it("adds them first in the row, tagged, the pill showing while the server checks X", async () => {
    let answer!: (v: unknown) => void;
    addCatalystAction.mockReturnValueOnce(new Promise((r) => (answer = r)));
    renderRally();
    await addHandle("@MayaTest");

    const pending = await screen.findByRole("button", { name: "@mayatest" });
    expect(pending).toHaveAttribute("data-pending", "true");
    expect(pending).toHaveAttribute("aria-pressed", "true");
    expect(addCatalystAction).toHaveBeenCalledWith("token", { ...pair, handle: "mayatest" });

    await act(async () => answer({ success: true, data: { catalyst: mayaRow, added: true }, message: "Added @mayatest. Everyone sees them within 5 minutes." }));
    await waitFor(() => expect(screen.getByRole("button", { name: "@mayatest" })).not.toHaveAttribute("data-pending"));
    const pills = within(screen.getByRole("group", { name: "Tag key catalysts" })).getAllByRole("button", { pressed: true });
    expect(pills.map((p) => p.textContent)).toEqual(["M@mayatest"]);
    expect(screen.getByRole("button", { name: "@pete_rizzo_" })).toHaveAttribute("aria-pressed", "false");
    expect(shareArgs.current?.text).toContain("@mayatest");
    expect(toast.success).toHaveBeenCalledWith("Added @mayatest. Everyone sees them within 5 minutes.");
  });

  it("rolls the pill back with the server's sentence", async () => {
    addCatalystAction.mockResolvedValueOnce({ success: false, error: "x_account_not_found", message: "We couldn't find @typo on X. Check the handle." });
    renderRally();
    await addHandle("typo");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("We couldn't find @typo on X. Check the handle."));
    expect(screen.queryByRole("button", { name: "@typo" })).toBeNull();
    expect(shareArgs.current?.text).not.toContain("@typo");
  });

  it("will not send a handle X could not have", async () => {
    renderRally();
    fireEvent.click(await screen.findByRole("button", { name: "Add someone to tag" }));
    fireEvent.change(screen.getByLabelText(/Their X handle/), { target: { value: "not a handle" } });
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  it("a pill this add put on the list carries a ×: removed at once, untagged; rolled back on a refusal", async () => {
    addCatalystAction.mockResolvedValueOnce({ success: true, data: { catalyst: mayaRow, added: true }, message: "Added @mayatest." });
    renderRally();
    await addHandle("mayatest");
    const remove = await screen.findByRole("button", { name: "Remove @mayatest" });
    expect(screen.queryByRole("button", { name: "Remove @pete_rizzo_" })).toBeNull();

    let answer!: (v: unknown) => void;
    removeAddedCatalystAction.mockReturnValueOnce(new Promise((r) => (answer = r)));
    fireEvent.click(remove);
    await waitFor(() => expect(screen.queryByRole("button", { name: "@mayatest" })).toBeNull());
    expect(shareArgs.current?.text).not.toContain("@mayatest");
    expect(removeAddedCatalystAction).toHaveBeenCalledWith("token", { podcastId: pair.podcastId, catalystId: "c9" });
    await act(async () => answer({ success: false, error: "forbidden", message: "You can remove only people you added here. Others are removed in the Admin Hub." }));
    await waitFor(() => expect(screen.getByRole("button", { name: "@mayatest" })).toBeInTheDocument());
    expect(toast.error).toHaveBeenCalledWith("You can remove only people you added here. Others are removed in the Admin Hub.");

    removeAddedCatalystAction.mockResolvedValueOnce({ success: true, data: { catalystId: "c9" }, message: "Removed." });
    fireEvent.click(screen.getByRole("button", { name: "Remove @mayatest" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Removed."));
    expect(screen.queryByRole("button", { name: "@mayatest" })).toBeNull();
    expect(shareArgs.current?.text).not.toContain("@mayatest");
  });

  it("someone already on the list gets tagged but no ×: the add did not put them there", async () => {
    addCatalystAction.mockResolvedValueOnce({ success: true, data: { catalyst: mayaRow, added: false }, message: "@mayatest is already on the list." });
    renderRally();
    await addHandle("mayatest");
    await waitFor(() => expect(screen.getByRole("button", { name: "@mayatest" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByRole("button", { name: "Remove @mayatest" })).toBeNull();
  });
});

/* The exits' write mark (`flowExit.ts`): an add or a removal the server took marks history; a refusal does not. */
describe("the flow's write mark", () => {
  it("is set once when an add lands, and not when it is refused", async () => {
    addCatalystAction.mockResolvedValueOnce({ success: false, error: "x_account_not_found", message: "We couldn't find @typo on X." });
    renderRally();
    await addHandle("typo");
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(noteFlowWrite).not.toHaveBeenCalled();

    addCatalystAction.mockResolvedValueOnce({ success: true, data: { catalyst: mayaRow, added: true }, message: "Added @mayatest." });
    await addHandle("mayatest");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Added @mayatest."));
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });

  it("is set once when a removal lands, and not when it is refused", async () => {
    addCatalystAction.mockResolvedValueOnce({ success: true, data: { catalyst: mayaRow, added: true }, message: "Added @mayatest." });
    renderRally();
    await addHandle("mayatest");
    const remove = await screen.findByRole("button", { name: "Remove @mayatest" });
    jest.mocked(noteFlowWrite).mockClear();

    removeAddedCatalystAction.mockResolvedValueOnce({ success: false, error: "forbidden", message: "You can remove only people you added here." });
    fireEvent.click(remove);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("You can remove only people you added here."));
    expect(noteFlowWrite).not.toHaveBeenCalled();

    removeAddedCatalystAction.mockResolvedValueOnce({ success: true, data: { catalystId: "c9" }, message: "Removed." });
    fireEvent.click(await screen.findByRole("button", { name: "Remove @mayatest" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Removed."));
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });
});
