import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { PodcastWelcomeModal, SpeakerWelcomeModal } from "../PageWelcomeModals";
import { buildPodcastWelcome, buildSpeakerWelcome, type PodcastWelcomeInput, type SpeakerWelcomeInput } from "../pageWelcomeLogic";
import type { WelcomeVariant } from "../welcomeLogic";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

const NOW = Date.parse("2026-09-28T12:00:00Z");

const pod: PodcastWelcomeInput = {
  podcastName: "The Joe Rogan Experience",
  voteCount: 1234,
  guestCount: 56,
  askedCount: 9,
  askAvailable: true,
  boardAvailable: true,
  activities: [],
  nowMs: NOW,
};

const spk: SpeakerWelcomeInput = {
  speakerName: "Michael Saylor",
  speakerFirstName: "Michael",
  voteCount: 1049,
  showCount: 12,
  fanCount: 800,
  askAvailable: true,
  boardAvailable: true,
  activities: [],
  nowMs: NOW,
};

function setupPodcast(over: Partial<PodcastWelcomeInput> = {}, variant?: WelcomeVariant) {
  const h = {
    onOpenChange: jest.fn(),
    onAction: jest.fn(),
    handlers: { nominate: jest.fn(), board: jest.fn(), ask: jest.fn(), share: jest.fn() },
  };
  render(
    <PodcastWelcomeModal
      open
      onOpenChange={h.onOpenChange}
      model={buildPodcastWelcome({ ...pod, ...over })}
      variant={variant}
      podcastName={pod.podcastName}
      podcastImageUrl={null}
      handlers={h.handlers}
      onAction={h.onAction}
    />,
  );
  return h;
}

function setupSpeaker(over: Partial<SpeakerWelcomeInput> = {}, variant?: WelcomeVariant) {
  const h = {
    onOpenChange: jest.fn(),
    onAction: jest.fn(),
    handlers: { vote: jest.fn(), board: jest.fn(), ask: jest.fn(), share: jest.fn() },
  };
  render(
    <SpeakerWelcomeModal
      open
      onOpenChange={h.onOpenChange}
      model={buildSpeakerWelcome({ ...spk, ...over })}
      variant={variant}
      speakerName={spk.speakerName}
      speakerImageUrl={null}
      handlers={h.handlers}
      onAction={h.onAction}
    />,
  );
  return h;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("PodcastWelcomeModal", () => {
  it("names the show, leaves the guest as the fan's pick, and shows the show's numbers", () => {
    setupPodcast();
    expect(screen.getByRole("heading", { name: "Get the guests you want on The Joe Rogan Experience" })).toBeInTheDocument();
    expect(document.querySelector("[data-page-welcome='podcast']")).not.toBeNull();
    // The guest is the fan's pick: a "?" in the gold ring, the show in its violet plate.
    const marks = Array.from(document.querySelectorAll("[data-welcome-mark]"));
    expect(marks.map((m) => m.getAttribute("data-welcome-mark"))).toEqual(["person", "show"]);
    expect(marks[0].hasAttribute("data-welcome-mystery")).toBe(true);
    expect(marks[1].hasAttribute("data-welcome-mystery")).toBe(false);
    act(() => {
      jest.runAllTimers();
    });
    expect(screen.getByText("1,234")).toBeInTheDocument();
    expect(screen.getByText("guests nominated")).toBeInTheDocument();
    for (const title of ["Vote on the board", "Ask a thoughtful question", "Bring others in"]) {
      expect(screen.getByRole("button", { name: new RegExp(title) })).toBeInTheDocument();
    }
    // Nothing nomination-only: no spot tile, no inviter line.
    expect(screen.queryByText("your spot")).toBeNull();
    expect(screen.queryByRole("button", { name: "Vote now" })).toBeNull();
  });

  it("closes first, then opens the nominate flow from its card", () => {
    const h = setupPodcast();
    fireEvent.click(screen.getByRole("button", { name: /^Nominate a guest/ }));
    expect(h.onOpenChange).toHaveBeenCalledWith(false);
    expect(h.onAction).toHaveBeenCalledWith("nominate");
    expect(h.handlers.nominate).not.toHaveBeenCalled();
    act(() => {
      jest.runAllTimers();
    });
    expect(h.handlers.nominate).toHaveBeenCalledTimes(1);
    expect(h.onAction).not.toHaveBeenCalledWith("dismiss");
  });

  it("sends 'Vote on the board' to the page's guest board", () => {
    const h = setupPodcast();
    fireEvent.click(screen.getByRole("button", { name: /Vote on the board/ }));
    expect(h.onAction).toHaveBeenCalledWith("board");
    act(() => {
      jest.runAllTimers();
    });
    expect(h.handlers.board).toHaveBeenCalledTimes(1);
    expect(h.handlers.nominate).not.toHaveBeenCalled();
  });

  it("shows a show nobody has nominated for as taking nominations, with no badge", () => {
    setupPodcast({ voteCount: 0, guestCount: 0, askedCount: 0 });
    expect(document.querySelector("[data-welcome-heat]")).toBeNull();
    expect(screen.getByText("Taking nominations")).toBeInTheDocument();
  });

  it("puts a '?' record for the guest on DJ the Zeitgeist's deck", () => {
    setupPodcast({}, "mascot");
    const discs = Array.from(document.querySelectorAll("[data-welcome-disc]"));
    expect(discs.map((d) => d.getAttribute("data-welcome-disc"))).toEqual(["person", "show"]);
    expect(discs[0].hasAttribute("data-welcome-mystery")).toBe(true);
    // His line, not the description under the title (that one says "Add your vote").
    expect(screen.getByText("guests so far. Add yours.", { exact: false })).toBeInTheDocument();
  });
});

describe("SpeakerWelcomeModal", () => {
  it("names the speaker and leaves the show as the fan's pick", () => {
    setupSpeaker();
    expect(screen.getByRole("heading", { name: "Get Michael Saylor on the shows you want" })).toBeInTheDocument();
    expect(document.querySelector("[data-page-welcome='speaker']")).not.toBeNull();
    const marks = Array.from(document.querySelectorAll("[data-welcome-mark]"));
    expect(marks.map((m) => m.getAttribute("data-welcome-mark"))).toEqual(["person", "show"]);
    expect(marks[0].hasAttribute("data-welcome-mystery")).toBe(false);
    expect(marks[1].hasAttribute("data-welcome-mystery")).toBe(true);
  });

  it("votes from its card, after closing", () => {
    const h = setupSpeaker();
    fireEvent.click(screen.getByRole("button", { name: /^Vote for Michael/ }));
    expect(h.onAction).toHaveBeenCalledWith("vote");
    act(() => {
      jest.runAllTimers();
    });
    expect(h.handlers.vote).toHaveBeenCalledTimes(1);
  });

  it("sends 'Back a show in the race' to the board and 'Bring others in' to the share", () => {
    const h = setupSpeaker();
    fireEvent.click(screen.getByRole("button", { name: /Back a show in the race/ }));
    act(() => {
      jest.runAllTimers();
    });
    expect(h.handlers.board).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Bring others in/ }));
    act(() => {
      jest.runAllTimers();
    });
    expect(h.handlers.share).toHaveBeenCalledTimes(1);
  });

  it("puts a '?' record for the show on DJ the Zeitgeist's deck", () => {
    setupSpeaker({}, "mascot");
    const discs = Array.from(document.querySelectorAll("[data-welcome-disc]"));
    expect(discs.map((d) => d.getAttribute("data-welcome-disc"))).toEqual(["person", "show"]);
    expect(discs[1].hasAttribute("data-welcome-mystery")).toBe(true);
    expect(screen.getByText("people want Michael on a show. Make it", { exact: false })).toBeInTheDocument();
  });
});
