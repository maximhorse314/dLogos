// components/admin/hub/__tests__/HubEntitySearch.test.tsx
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HubEntitySearch } from "@/components/admin/hub/HubEntitySearch";
import { createMockHubSearchSource } from "@/components/admin/hub/data/mockSearch";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";

describe("HubEntitySearch", () => {
  it("filters by kind and query and hands back the picked entity", async () => {
    const onPick = jest.fn();
    render(<HubEntitySearch source={createMockHubSearchSource(HUB_FIXTURES)} onPick={onPick} />);
    fireEvent.click(screen.getByRole("tab", { name: "Speakers" }));
    fireEvent.change(screen.getByPlaceholderText(/Search a podcast, speaker or nomination/), { target: { value: "say" } });
    const hit = await screen.findByText("Michael Saylor");
    fireEvent.click(hit.closest("button")!);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: "speaker", name: "Michael Saylor" }));
  });
  /**
   * The /admin Pledges pane reuses this search to pick where causes are written: a
   * nomination or a show. A speaker alone names neither, so the pane offers only those
   * two kinds and labels the row's action for what it does there.
   */
  it("offers only the kinds a caller asks for, with the caller's placeholder and action label", async () => {
    const onPick = jest.fn();
    render(
      <HubEntitySearch
        source={createMockHubSearchSource(HUB_FIXTURES)}
        onPick={onPick}
        kinds={["nomination", "podcast"]}
        placeholder="Search a speaker, show or nomination"
        actionLabel="Pick"
      />,
    );
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Nominations", "Podcasts"]);
    expect(screen.getByRole("tab", { name: "Nominations" })).toHaveAttribute("aria-selected", "true");
    fireEvent.change(screen.getByPlaceholderText("Search a speaker, show or nomination"), { target: { value: "saylor" } });
    const hit = await screen.findByText("Michael Saylor on The Joe Rogan Experience");
    expect(screen.getByText("Pick")).toBeInTheDocument();
    fireEvent.click(hit.closest("button")!);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ kind: "nomination" }));
  });
  // Before anything is typed there is no question, so there is no "nothing matched" answer.
  it("shows no empty-state claim before anything is typed", async () => {
    const empty = { search: jest.fn(async () => []) };
    render(<HubEntitySearch source={empty} onPick={() => {}} />);
    await waitFor(() => expect(empty.search).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText("Searching")).not.toBeInTheDocument());
    expect(screen.queryByText("Nothing matched.")).not.toBeInTheDocument();
  });
  it("says nothing matched", async () => {
    render(<HubEntitySearch source={createMockHubSearchSource(HUB_FIXTURES)} onPick={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/Search a podcast/), { target: { value: "zzz" } });
    await waitFor(() => expect(screen.getByText("Nothing matched.")).toBeInTheDocument());
    expect(screen.queryByText(/not answering/i)).not.toBeInTheDocument();
  });

  /**
   * A FAILED READ MUST NOT READ AS AN EMPTY RESULT. "Nothing matched." is a claim
   * about the data; a search that never answered has no claim to make, and an
   * admin told the former stops looking for a page that is plainly there.
   *
   * Before this the rejection was unhandled: the box sat on "Searching" forever
   * (and the promise surfaced as an unhandled rejection). Reachable in live mode
   * only, where `search()` is three real endpoints.
   */
  it("states a failed search rather than showing the empty state or hanging on Searching", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const failing = { search: jest.fn(async () => { throw new Error("network down"); }) };
    render(<HubEntitySearch source={failing} onPick={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/Search a podcast/), { target: { value: "saylor" } });

    await waitFor(() => expect(screen.getByText("Search is not answering right now.")).toBeInTheDocument());
    expect(screen.queryByText("Nothing matched.")).not.toBeInTheDocument();
    expect(screen.queryByText("Searching")).not.toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith("[admin-hub] entity search failed:", expect.any(Error));
    warnSpy.mockRestore();
  });

  it("clears the failure once a later search answers", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    let fail = true;
    const flaky = {
      search: jest.fn(async (kind: "podcast" | "speaker" | "nomination", q: string) => {
        if (fail) throw new Error("network down");
        return createMockHubSearchSource(HUB_FIXTURES).search(kind, q);
      }),
    };
    render(<HubEntitySearch source={flaky} onPick={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/Search a podcast/), { target: { value: "say" } });
    await waitFor(() => expect(screen.getByText("Search is not answering right now.")).toBeInTheDocument());

    fail = false;
    fireEvent.click(screen.getByRole("tab", { name: "Speakers" }));
    await screen.findByText("Michael Saylor");
    expect(screen.queryByText(/not answering/i)).not.toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith("[admin-hub] entity search failed:", expect.any(Error));
    warnSpy.mockRestore();
  });
});
