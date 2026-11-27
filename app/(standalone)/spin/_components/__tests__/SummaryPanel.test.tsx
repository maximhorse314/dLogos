import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { spinCards, spinShows, spinSpeakers } from "@/lib/spin/data";
import { SUMMARY_LINES, unsavedLine } from "@/lib/spin/flowCopy";
import { resolveLandings } from "@/lib/spin/spinLogic";
import { SummaryPanel } from "../SummaryPanel";
import type { SpinVote } from "@/lib/spin/types";

const landings = resolveLandings(spinSpeakers, spinShows, spinCards);
const vote = (i: number): SpinVote => ({ landing: landings[i], comment: "", recorded: false, recording: null, pledge: null, shared: [] });

describe("SummaryPanel", () => {
  it("never says it is all on the record while a vote failed to save, and says what to do", () => {
    const votes = [vote(0), vote(1)];
    const onRetry = jest.fn();
    render(<SummaryPanel votes={votes} loaded={new Set<string>()} onOpen={jest.fn()} saved={{ [landings[0].id]: "failed", [landings[1].id]: "saved" }} onRetry={onRetry} />);
    for (const line of SUMMARY_LINES) expect(screen.queryByText(line)).toBeNull();
    expect(screen.getByText(unsavedLine(1))).toBeTruthy();
    fireEvent.click(screen.getByText("Not saved. Tap to retry"));
    expect(onRetry).toHaveBeenCalledWith(votes[0]);
  });

  it("counts every unsaved vote", () => {
    render(<SummaryPanel votes={[vote(0), vote(1)]} loaded={new Set<string>()} onOpen={jest.fn()} saved={{ [landings[0].id]: "failed", [landings[1].id]: "failed" }} />);
    expect(screen.getByText("2 votes aren't saved yet. Tap one to try again.")).toBeTruthy();
  });

  it("keeps the usual lines once everything is saved", () => {
    render(<SummaryPanel votes={[vote(0)]} loaded={new Set<string>()} onOpen={jest.fn()} saved={{ [landings[0].id]: "saved" }} />);
    expect(screen.queryByText(unsavedLine(1))).toBeNull();
    expect(document.querySelector("[data-spin-rotating]")).not.toBeNull();
  });
});
