// components/admin/hub/__tests__/ManagersPanel.test.tsx
import React from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ManagersPanel } from "@/components/admin/hub/sections/ManagersPanel";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
import { toast } from "sonner";

describe("ManagersPanel", () => {
  beforeEach(() => jest.clearAllMocks());

  it("adds a manager, lists them with who added them, and toasts the route's sentence", async () => {
    await renderWithHub(<ManagersPanel />, { kind: "podcast" });
    expect(await screen.findByText("No managers yet.")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "Manager email" }), { target: { value: " Host@Show.fm " } });
    fireEvent.click(screen.getByRole("button", { name: "Add manager" }));

    await waitFor(() => expect(within(screen.getByTestId("hub-manager")).getByText("host@show.fm")).toBeInTheDocument());
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("host@show.fm can now manage this podcast."));
    // The re-read replaces the optimistic row with the server's, which says who added it.
    await waitFor(() => expect(within(screen.getByTestId("hub-manager")).getByText(/Added by ankit@dlogos\.xyz/)).toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Manager email" })).toHaveValue("");
  });

  it("toasts a refusal and rolls the optimistic row back", async () => {
    const { source } = await renderWithHub(<ManagersPanel />, { kind: "podcast" });
    await screen.findByText("No managers yet.");
    jest.spyOn(source, "addManager").mockRejectedValueOnce(new Error("That doesn't look like an email address."));

    fireEvent.change(screen.getByRole("textbox", { name: "Manager email" }), { target: { value: "nope@x" } });
    fireEvent.click(screen.getByRole("button", { name: "Add manager" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("That doesn't look like an email address."));
    expect(await screen.findByText("No managers yet.")).toBeInTheDocument();
  });

  it("removes only after the inline confirm", async () => {
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    await source.addManager(fixtureFor("podcast").entity, "host@show.fm");
    await renderWithHub(<ManagersPanel />, { kind: "podcast", source });
    const row = await screen.findByTestId("hub-manager");

    fireEvent.click(within(row).getByRole("button", { name: "Remove host@show.fm?" }));
    expect(screen.getByText(/lose access to this podcast's hub/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("hub-manager")).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: "Remove host@show.fm?" }));
    fireEvent.click(within(screen.getByTestId("hub-manager")).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("No managers yet.")).toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("host@show.fm can no longer manage this podcast."));
  });
});
