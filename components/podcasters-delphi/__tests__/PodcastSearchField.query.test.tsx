import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PodcastSearchField } from "../PodcastSearchField";

/** Shortening the query below two characters clears and closes the results in the change handler. */
describe("PodcastSearchField", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ data: { podcasts: [{ id: "p1", name: "The Daily", slug: "the-daily" }] } }),
    })) as unknown as typeof fetch;
  });
  afterEach(() => jest.useRealTimers());

  it("shows results for a query and clears them when it gets too short", async () => {
    render(<PodcastSearchField onSelect={jest.fn()} />);
    const input = screen.getByLabelText("Search for your podcast");

    fireEvent.change(input, { target: { value: "da" } });
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    expect(screen.getByRole("option", { name: /The Daily/ })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "d" } });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
