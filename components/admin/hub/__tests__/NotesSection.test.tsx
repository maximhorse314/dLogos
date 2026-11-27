// components/admin/hub/__tests__/NotesSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { NotesSection } from "@/components/admin/hub/sections/NotesSection";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));

describe("NotesSection", () => {
  it("lists existing notes newest first with author, and appends a new one at the top", async () => {
    await renderWithHub(<NotesSection />, { kind: "nomination" });
    const items = await screen.findAllByTestId("hub-note");
    expect(items.length).toBe(2);
    expect(items[0].textContent).toMatch(/ankit@dlogos.xyz/);
    fireEvent.change(screen.getByPlaceholderText(/Add a note for other admins/), { target: { value: "Call scheduled for Friday." } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await waitFor(() => expect(screen.getAllByTestId("hub-note").length).toBe(3));
    expect(screen.getAllByTestId("hub-note")[0].textContent).toMatch(/Call scheduled for Friday/);
    expect(screen.queryByRole("button", { name: /delete|edit/i })).toBeNull();
  });

  it("empty state", async () => {
    await renderWithHub(<NotesSection />, { kind: "speaker" });
    await screen.findByText("No notes yet.");
  });
});
