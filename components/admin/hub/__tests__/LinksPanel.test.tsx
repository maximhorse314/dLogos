// components/admin/hub/__tests__/LinksPanel.test.tsx
import React from "react";
import { screen, fireEvent, waitFor, act } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { LinksPanel } from "@/components/admin/hub/sections/LinksPanel";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/components/admin/hub/storedCards", () => ({
  ...jest.requireActual("@/components/admin/hub/storedCards"),
  regenerateStoredCards: jest.fn(async () => ({ ok: 5, failed: 0 })),
}));
import { regenerateStoredCards } from "@/components/admin/hub/storedCards";
import { toast } from "sonner";
import { HUB_COPY } from "@/components/admin/hub/copy";

/**
 * The load-bearing behaviour is CHECK BEFORE CONFIRM: the button stays disabled
 * until the server has said the alias is free. Nothing here asserts that a
 * checked alias is guaranteed — the UNIQUE index owns that, and the panel's job
 * is only to make the collision rare and legible.
 */
describe("LinksPanel", () => {
  const type = (value: string) => fireEvent.change(screen.getByLabelText("New short link"), { target: { value } });
  const confirm = () => screen.getByRole("button", { name: "Create link" });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  /** The panel debounces; advance past it and let the reply settle. */
  async function settle() {
    // Inside act: the debounce fires a state update, and so does its reply.
    await act(async () => {
      jest.advanceTimersByTime(400);
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("starts empty and refuses to confirm nothing", async () => {
    await renderWithHub(<LinksPanel />, { kind: "podcast" });
    jest.runOnlyPendingTimers();
    await waitFor(() => expect(screen.getByText("No short links yet.")).toBeInTheDocument());
    expect(confirm()).toBeDisabled();
  });

  it("enables Confirm only once the check says the alias is free", async () => {
    await renderWithHub(<LinksPanel />, { kind: "podcast" });
    type("jre");
    expect(confirm()).toBeDisabled();
    await settle();
    await waitFor(() => expect(screen.getByTestId("hub-link-status")).toHaveTextContent("Free to use."));
    expect(confirm()).toBeEnabled();
  });

  it("keeps Confirm disabled on a malformed alias and says what is allowed", async () => {
    await renderWithHub(<LinksPanel />, { kind: "podcast" });
    type("Not A Link!");
    await settle();
    await waitFor(() =>
      expect(screen.getByTestId("hub-link-status")).toHaveTextContent(/Lowercase letters, numbers and single hyphens/),
    );
    expect(confirm()).toBeDisabled();
  });

  it("creates the link, lists it as its full public URL, and clears the field", async () => {
    await renderWithHub(<LinksPanel />, { kind: "podcast" });
    type("jre");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());

    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getAllByTestId("hub-link").length).toBe(1));
    // The host comes from the ORIGIN, not a literal: on testnet Copy must hand
    // the admin a testnet link. jsdom's origin is http://localhost.
    expect(screen.getByText(`${window.location.host}/d/jre`)).toBeInTheDocument();
    expect(screen.getByLabelText("New short link")).toHaveValue("");
  });

  it("reports an alias already used by ANOTHER page as taken", async () => {
    // The check is global because the index is: an alias taken on the podcast
    // page must read as taken while the speaker page is open, or the create
    // would be offered and then 409.
    const { source } = await renderWithHub(<LinksPanel />, { kind: "podcast" });
    type("jre");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getAllByTestId("hub-link").length).toBe(1));

    const speakerEntity = { kind: "speaker" as const, key: "speaker-1", name: "x", href: "/x" };
    await expect(source.checkAlias(speakerEntity, "jre")).resolves.toEqual({
      alias: "jre",
      available: false,
      reason: "taken",
    });
  });

  it("removes a link only after the admin confirms, and says what breaks", async () => {
    const confirmSpy = jest.spyOn(window, "confirm").mockReturnValue(false);
    await renderWithHub(<LinksPanel />, { kind: "podcast" });
    type("jre");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.getAllByTestId("hub-link").length).toBe(1));

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/lands on a 404/));
    // Declined: the link is still there.
    expect(screen.getAllByTestId("hub-link").length).toBe(1);

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.getByText("No short links yet.")).toBeInTheDocument());
    confirmSpy.mockRestore();
  });

  it("shows Auto and Shared chips", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const source = {
      ...base,
      links: jest.fn(async () => [
        { id: "a1", alias: "g-on-p", disabled: false, createdAt: "2026-09-01T00:00:00.000Z", source: "auto" as const, shared: true },
      ]),
    };
    await renderWithHub(<LinksPanel />, { kind: "nomination", source });
    jest.runOnlyPendingTimers();
    const row = await screen.findByTestId("hub-link");
    expect(row).toHaveTextContent("Auto");
    expect(row).toHaveTextContent("Shared");
  });

  it("re-renders the page's cards after creating a link", async () => {
    (regenerateStoredCards as jest.Mock).mockClear();
    await renderWithHub(<LinksPanel />, { kind: "nomination" });
    type("jre-saylor");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());
    await act(async () => {
      fireEvent.click(confirm());
    });
    await waitFor(() => expect(regenerateStoredCards).toHaveBeenCalledTimes(1));
  });

  it("redraws the page's stored cards on the server, through the page's own source, when the link changes", async () => {
    (regenerateStoredCards as jest.Mock).mockClear();
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    await renderWithHub(<LinksPanel />, { kind: "nomination", source });
    type("jre-saylor");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());
    await act(async () => {
      fireEvent.click(confirm());
    });
    await waitFor(() => expect(regenerateStoredCards).toHaveBeenCalledTimes(1));
    expect((regenerateStoredCards as jest.Mock).mock.calls[0][0]).toBe(source);
  });

  it("does not claim the cards updated when there was nothing stored to redraw", async () => {
    (regenerateStoredCards as jest.Mock).mockClear().mockResolvedValueOnce({ ok: 0, failed: 0 });
    (toast.success as jest.Mock).mockClear();
    await renderWithHub(<LinksPanel />, { kind: "nomination" });
    type("jre-saylor");
    await settle();
    await waitFor(() => expect(confirm()).toBeEnabled());
    await act(async () => {
      fireEvent.click(confirm());
    });
    await waitFor(() => expect(regenerateStoredCards).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(toast.success).toHaveBeenCalledWith(HUB_COPY.links.created);
    expect(toast.success).not.toHaveBeenCalledWith(HUB_COPY.links.cardsUpdated);
  });
});
