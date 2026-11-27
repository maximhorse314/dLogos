import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { parseFlowUrl } from "../../_lib/state";

/*
 * VIDEO FIRST (C2, 2026-10-07; same on `main`): Shape (`/nominate/comment`) and Shape after
 * money (`/nominate/backing-comment`) open on "Record a video", in the static frame (before the
 * step's data is in) and after. Shape's frame (docs/routes/nominate.md, "Card steps: a static
 * frame"): its controls are pending until the data is published, and the box is prefilled from
 * the vote it attaches to once that is known (`?sig=`'s, or the signed-in fan's from the viewer part).
 */

let mockViewerStatus: "pending" | "in" | "out" = "out";
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: mockViewerStatus, viewer: null }) }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }) }));
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userInfo: null }) }));
jest.mock("../../_lib/actions", () => ({ saveVoteCommentAction: jest.fn() }));
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: jest.fn() }));
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: jest.fn(), referrerCode: () => null }));
jest.mock("../islands/VoiceRecordPanel", () => ({ VoiceRecordPanel: () => <div aria-label="recorder" role="region" /> }));

import { CommentStepIsland, type ShapeData } from "../islands/CommentStepIsland";
import { StepDataProvider } from "../islands/StepData";
import { renderShape } from "./shapeHarness";

const show = { key: "huberman-lab", slug: "huberman-lab", id: "show-1", name: "Huberman Lab", imageUrl: "", totals: null, domains: [] } as unknown as LiveShow;
const speaker: LiveSpeaker = {
  key: "naval",
  slug: "naval",
  profileId: "profile-1",
  handle: "@naval",
  name: "Naval Ravikant",
  shortName: "Naval",
  imageUrl: "",
  openCount: null,
  totalVotes: null,
};
const SIG = { id: "22222222-2222-4222-8222-222222222222", inviteCode: null, signatureNumber: 3, comment: "Because the timing is right." };

function data(over: Partial<ShapeData> = {}): ShapeData {
  return {
    variant: "vote",
    entryKind: "nominate",
    speaker,
    show,
    existing: null,
    awaitsViewer: false,
    backHref: null,
    rallyState: parseFlowUrl({ podcast: show.slug, guest: "naval" }, "comment"),
    ...over,
  };
}

/** The frame as the static shell has it: no data published yet. */
function renderFrame(step: "comment" | "backingComment" = "comment") {
  return render(
    <StepDataProvider>
      <CommentStepIsland step={step} chip={null} title={null} sub={null} />
    </StepDataProvider>,
  );
}

const selected = () => screen.getAllByRole("tab").filter((tab) => tab.getAttribute("aria-selected") === "true").map((tab) => tab.textContent);
const primary = () => screen.getByRole("button", { name: "Add your voice" });

beforeEach(() => {
  mockViewerStatus = "out";
});

describe("Shape: the tab it opens on", () => {
  it.each<["comment" | "backingComment"]>([["comment"], ["backingComment"]])("the static frame of %s opens on Record a video, its controls pending", async (step) => {
    renderFrame(step);
    expect(selected()).toEqual(["Record a video"]);
    // The recorder loads through next/dynamic, so it arrives a tick later.
    expect(await screen.findByRole("region", { name: "recorder" })).toBeInTheDocument();
    expect(primary()).toBeDisabled();
    expect(primary()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeDisabled();
  });

  it.each<[string, Partial<ShapeData>, "comment" | "backingComment"]>([
    ["the journey's Shape", { variant: "vote", entryKind: "nominate" }, "comment"],
    ["a card's quick vote", { variant: "vote", entryKind: "quick" }, "comment"],
    ["a voted entry", { variant: "voice", entryKind: "voted", existing: SIG }, "comment"],
    ["Shape after a pledge", { variant: "pledge", entryKind: "pledge", existing: SIG }, "backingComment"],
    ["Shape after a boost", { variant: "boost", entryKind: "boost", existing: SIG }, "backingComment"],
  ])("stays on Record a video once %s's data is in, its controls ready", (_, over, step) => {
    renderShape(data(over), { step });
    expect(selected()).toEqual(["Record a video"]);
    expect(primary()).toBeEnabled();
  });
});

describe("Shape: the box waits for the vote it attaches to", () => {
  it("is pending in the static frame", () => {
    renderFrame();
    fireEvent.click(screen.getByRole("tab", { name: "Write a comment" }));
    expect(screen.getByRole("textbox")).toBeDisabled();
  });

  it("is prefilled from ?sig='s vote once the data is in", () => {
    renderShape(data({ variant: "voice", entryKind: "voted", existing: SIG }), { mode: "write" });
    expect(screen.getByRole("textbox")).toBeEnabled();
    expect(screen.getByRole("textbox")).toHaveValue(SIG.comment);
  });

  it("waits, signed in, for the viewer part's vote, then is prefilled from it", () => {
    mockViewerStatus = "in";
    const { unmount } = renderShape(data({ variant: "voice", entryKind: "voted", awaitsViewer: true }), { mode: "write" });
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(primary()).toBeDisabled();
    unmount();

    renderShape(data({ variant: "voice", entryKind: "voted", awaitsViewer: true }), { mode: "write", viewer: { existing: SIG, pledgeRecap: null } });
    expect(screen.getByRole("textbox")).toBeEnabled();
    expect(screen.getByRole("textbox")).toHaveValue(SIG.comment);
    expect(primary()).toBeEnabled();
  });

  it("goes at once for a signed-out fan, with nothing to prefill", () => {
    renderShape(data({ variant: "voice", entryKind: "voted", awaitsViewer: true }), { mode: "write" });
    expect(screen.getByRole("textbox")).toBeEnabled();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});
