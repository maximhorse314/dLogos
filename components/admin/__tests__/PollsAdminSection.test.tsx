import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PollsAdminSection } from "../PollsAdminSection";

/**
 * The polls list's loading state (a read per session, filter and reload) and the hand-written
 * poll's subject search (searching until the current query answers; nothing under two characters).
 */

jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "tok" }) }));
jest.mock("@/components/admin/seeding/promptClient", () => ({ fetchActivePrompts: jest.fn(), savePromptEdits: jest.fn() }));

const EMPTY = "No polls yet. Run the generator, or check that generation is enabled in Settings.";
type Reply = { resolve: (body: unknown) => void };
let listReads: Reply[];
const fetchMock = jest.fn((url: string) => {
  if (url.startsWith("/api/v2/admin/polls?")) {
    return new Promise((resolve) => {
      listReads.push({ resolve: (body) => resolve({ json: async () => body }) });
    });
  }
  if (url.startsWith("/api/v2/profiles/search")) {
    return Promise.resolve({ json: async () => ({ success: true, data: [{ id: "p1", first_name: "Ada", last_name: "Lovelace" }] }) });
  }
  return Promise.resolve({ json: async () => ({ success: false }) });
});

beforeEach(() => {
  listReads = [];
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const answerList = async () => {
  await act(async () => listReads[listReads.length - 1].resolve({ success: true, data: { polls: [] } }));
};

test("loading until the list read answers; Refresh and the filter read again", async () => {
  render(<PollsAdminSection />);
  expect(screen.queryByText(EMPTY)).toBeNull();
  await answerList();
  expect(screen.getByText(EMPTY)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
  expect(screen.queryByText(EMPTY)).toBeNull();
  await answerList();
  expect(screen.getByText(EMPTY)).toBeInTheDocument();

  fireEvent.click(screen.getByLabelText("Only polls with an unlinked option"));
  expect(screen.queryByText(EMPTY)).toBeNull();
  expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("needs_link=true"), expect.anything());
  await answerList();
  expect(listReads).toHaveLength(3);
  expect(screen.getByText(EMPTY)).toBeInTheDocument();
});

test("the subject search: searching until the query answers, nothing under two characters", async () => {
  render(<PollsAdminSection />);
  await answerList();
  fireEvent.click(screen.getByRole("button", { name: /Write one/ }));
  const box = screen.getByPlaceholderText("Search speakers...");

  fireEvent.change(box, { target: { value: "a" } });
  expect(screen.queryByText("Searching...")).toBeNull();

  fireEvent.change(box, { target: { value: "ad" } });
  expect(screen.getByText("Searching...")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Ada Lovelace" })).toBeInTheDocument();
  expect(screen.queryByText("Searching...")).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/v2/profiles/search?name=ad&"));

  fireEvent.change(box, { target: { value: "a" } });
  expect(screen.queryByRole("button", { name: "Ada Lovelace" })).toBeNull();
  expect(screen.queryByText("Searching...")).toBeNull();
});
