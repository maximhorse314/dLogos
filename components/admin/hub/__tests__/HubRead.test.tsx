// components/admin/hub/__tests__/HubRead.test.tsx
import React from "react";
import { screen } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { NotesSection } from "@/components/admin/hub/sections/NotesSection";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

/** The section's error boundary catches the failed read, and React logs each caught error (asserted, not printed). */
let errorLog: jest.SpyInstance;
beforeEach(() => {
  errorLog = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorLog.mockRestore());
const loggedCaught = (error: unknown) => errorLog.mock.calls.some((call) => call.includes(error));

describe("HubRead", () => {
  // A section that swallows its read error sits on the loading branch forever,
  // which is indistinguishable from a slow fetch. State it, and offer the retry.
  it("a failed read states the REASON it failed, with a way to try again", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const REASON = "Your session has expired. Sign out and sign in again.";
    const failure = new Error(REASON);
    const source = { ...base, notes: () => Promise.reject(failure) };
    await renderWithHub(<NotesSection />, { kind: "nomination", source });

    // The whole point: an expired session says so, instead of a generic line that
    // sends the reader off to check the database.
    expect(await screen.findByText(REASON)).toBeInTheDocument();
    expect(screen.queryByText("That did not load.")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByTestId("hub-note")).toBeNull();
    expect(screen.queryByText("No notes yet.")).toBeNull();
    expect(loggedCaught(failure)).toBe(true);
  });

  it("falls back to the generic line when the failure carries no sentence", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const source = { ...base, notes: () => Promise.reject("nothing useful") };
    await renderWithHub(<NotesSection />, { kind: "nomination", source });

    expect(await screen.findByText("That did not load.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(loggedCaught("nothing useful")).toBe(true);
  });
});
