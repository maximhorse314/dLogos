import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { TopThreePodium, pickTopThree, type PodiumItem } from "../TopThreePodium";

const item = (name: string, votes: number): PodiumItem => ({ key: name, name, imageUrl: null, votes });
const saylor = item("Michael Saylor", 333);
const wilson = item("Andrew Wilson", 120);
const heart = item("Richard Heart", 90);

describe("pickTopThree", () => {
  const rows = [
    { name: "Brand New Guest", votes: 0, rank: 7 },
    { name: "Richard Heart", votes: 90, rank: 3 },
    { name: "Michael Saylor", votes: 333, rank: 1 },
    { name: "Andrew Wilson", votes: 120, rank: 2 },
  ];

  it("ranks by votes, so a just-pinned zero-vote nomination cannot claim first", () => {
    expect(pickTopThree(rows, (r) => r.votes, (r) => r.rank).map((r) => r.name)).toEqual(["Michael Saylor", "Andrew Wilson", "Richard Heart"]);
  });

  it("breaks a vote tie by rank and leaves the input untouched", () => {
    const input = [
      { name: "A", votes: 10, rank: 2 },
      { name: "B", votes: 10, rank: 1 },
    ];
    expect(pickTopThree(input, (r) => r.votes, (r) => r.rank).map((r) => r.name)).toEqual(["B", "A"]);
    expect(input.map((r) => r.name)).toEqual(["A", "B"]);
  });
});

describe("TopThreePodium", () => {
  it("stands the top three 2nd, 1st, 3rd from left to right, each with its count", () => {
    render(<TopThreePodium kind="person" items={[saylor, wilson, heart]} openLabel="See the guest ranking" onOpen={() => {}} />);
    const places = screen.getAllByTestId("podium-place");
    expect(places.map((p) => p.getAttribute("data-place"))).toEqual(["2", "1", "3"]);
    expect(places.map((p) => p.querySelector("[data-podium-votes]")?.textContent)).toEqual(["120", "333", "90"]);
    // Each wears the leaderboard's rank medal.
    expect(places.map((p) => p.querySelector("[data-podium-rank]")?.textContent)).toEqual(["2", "1", "3"]);
  });

  it("keeps names out of the layout: each is its place's tooltip, and the label reads all three in order", () => {
    const onOpen = jest.fn();
    render(<TopThreePodium kind="person" items={[saylor, wilson, heart]} openLabel="See the guest ranking" onOpen={onOpen} />);
    expect(screen.queryByText(/Saylor|Wilson|Heart/)).toBeNull();
    expect(screen.getAllByTestId("podium-place").map((p) => p.getAttribute("title"))).toEqual(["Andrew Wilson", "Michael Saylor", "Richard Heart"]);
    const button = screen.getByRole("button", {
      name: "1st Michael Saylor, 333 votes; 2nd Andrew Wilson, 120 votes; 3rd Richard Heart, 90 votes. See the guest ranking.",
    });
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("stands shows on violet plates for a speaker page, a long name whole in the tooltip", () => {
    const longName = "The Diary Of A CEO with Steven Bartlett and Friends of the Show";
    render(<TopThreePodium kind="show" items={[item(longName, 1049)]} openLabel="See every show" onOpen={() => {}} />);
    expect(screen.getByRole("button")).toHaveAttribute("data-podium", "show");
    expect(screen.getByTestId("podium-place")).toHaveAttribute("title", longName);
    expect(screen.queryByText(longName)).toBeNull();
    expect(screen.getByRole("button", { name: `1st ${longName}, 1,049 votes. See every show.` })).toBeInTheDocument();
  });

  it("shows only the places that exist, and keeps the leader in the middle slot", () => {
    const { container, rerender } = render(<TopThreePodium kind="person" items={[saylor, wilson]} openLabel="See the guest ranking" onOpen={() => {}} />);
    expect(screen.getAllByTestId("podium-place").map((p) => p.getAttribute("data-place"))).toEqual(["2", "1"]);
    const slots = Array.from(screen.getByRole("button").children);
    expect(slots.map((s) => s.getAttribute("data-place") ?? "empty")).toEqual(["2", "1", "empty"]);

    rerender(<TopThreePodium kind="person" items={[saylor]} openLabel="See the guest ranking" onOpen={() => {}} />);
    expect(container.querySelectorAll("[data-podium-empty]")).toHaveLength(2);
    expect(screen.getByTestId("podium-place")).toHaveAttribute("data-place", "1");
  });

  it("renders nothing with nothing to rank", () => {
    const { container } = render(<TopThreePodium kind="person" items={[]} openLabel="See the guest ranking" onOpen={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("holds its space while the ranking loads", () => {
    render(<TopThreePodium kind="person" items={[]} loading openLabel="See the guest ranking" onOpen={() => {}} />);
    expect(screen.getByTestId("podium-loading")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status", { name: "Loading the top three" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
