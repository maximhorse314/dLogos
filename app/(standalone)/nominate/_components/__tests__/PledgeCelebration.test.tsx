import { act, fireEvent, render, screen } from "@testing-library/react";
import { PledgeCelebration, PLEDGED_MS } from "../islands/PledgeCelebration";
import type { Show, Speaker } from "@/lib/nominate/data";

const speaker = {
  key: "michael-levin",
  slug: "michael-levin",
  handle: "@drmichaellevin",
  name: "Michael Levin",
  imageUrl: "",
  openCount: 1,
  totalVotes: 12,
} as unknown as Speaker;

const show = {
  key: "dwarkesh",
  id: "11111111-1111-1111-1111-111111111111",
  slug: "dwarkesh-podcast",
  name: "Dwarkesh Podcast",
  imageUrl: "",
} as unknown as Show;

describe("PledgeCelebration", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("states the amount, the moment, and the mechanism", () => {
    render(
      <PledgeCelebration amountCents={2500} speaker={speaker} show={show} onDone={jest.fn()} />
    );
    expect(screen.getByText("Pledge recorded.")).toBeInTheDocument();
    // The accessible line carries the exact figure whatever the count-up shows.
    expect(screen.getByText(/\$25 of real capital/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /rally the others/i })).toHaveFocus();
  });

  it("hands over on the timer", () => {
    const onDone = jest.fn();
    render(
      <PledgeCelebration amountCents={2500} speaker={speaker} show={show} onDone={onDone} />
    );
    act(() => jest.advanceTimersByTime(PLEDGED_MS - 50));
    expect(onDone).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(100));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("hands over immediately on the button", () => {
    const onDone = jest.fn();
    render(
      <PledgeCelebration amountCents={2500} speaker={speaker} show={show} onDone={onDone} />
    );
    fireEvent.click(screen.getByRole("button", { name: /rally the others/i }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("the count-up lands on the exact amount", () => {
    render(
      <PledgeCelebration amountCents={2550} speaker={speaker} show={show} onDone={jest.fn()} />
    );
    act(() => jest.advanceTimersByTime(1000));
    // $25.50 — the final tick sets the true cents, not the whole-dollar snap.
    const amounts = screen.getAllByText(/\$25\.50/);
    expect(amounts.length).toBeGreaterThanOrEqual(1);
  });
});
