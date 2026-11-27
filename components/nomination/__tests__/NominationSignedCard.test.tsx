import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { NominationSignedCard } from "../NominationSignedCard";
import { NOMINATION_RAIL_COPY as COPY } from "../nominationPledgeCopy";

/**
 * The voted card (sign-card spec v3(c), v3.1).
 *
 * The assertions worth having here are the honesty ones: the ordinal is a real read or it is
 * not rendered at all, and none of the three quiet acts appears without a handler behind it.
 * Layout is the browser pass's job.
 */

const BASE = {
  signatureCount: 1240,
  signatureNumber: 87,
  onShareClick: jest.fn(),
  onVoiceClick: jest.fn(),
};

beforeEach(() => jest.clearAllMocks());

describe("NominationSignedCard", () => {
  it("keeps the count and the next goal", () => {
    render(<NominationSignedCard {...BASE} />);
    expect(screen.getByText("1,240")).toBeInTheDocument();
    expect(screen.getByText(/next goal/i)).toBeInTheDocument();
  });

  /**
   * v3.1. The confirmation is the fan's own position, and it sits on the meter's row rather
   * than in a band of its own.
   */
  it("states the fan's own ordinal", () => {
    render(<NominationSignedCard {...BASE} signatureNumber={87} />);
    expect(screen.getByText(COPY.voterOrdinal(87))).toBeInTheDocument();
    expect(screen.queryByText(COPY.voteConfirmedFallback)).not.toBeInTheDocument();
  });

  /**
   * THE LOAD-BEARING ONE. `signatureNumber` is 0 when neither the signer-stats read nor the
   * signature row answered. "#0" is a false claim about where someone stands on a public
   * board, and a guessed number is worse, so the card says the true thing it does know.
   */
  it("falls back to a sentence rather than inventing a position", () => {
    render(<NominationSignedCard {...BASE} signatureNumber={0} />);
    expect(screen.getByText(COPY.voteConfirmedFallback)).toBeInTheDocument();
    expect(screen.queryByText(/#0/)).not.toBeInTheDocument();
  });

  /**
   * ITEM 29: the ordinal is also a door.
   *
   * Both halves are required, and the second is the honesty one: with no real ordinal
   * there is no number to personalize a card with, so the line stays what it was rather
   * than becoming a control that would open a card claiming a position nobody holds.
   */
  describe("rallying from the fan's own position", () => {
    it("turns the ordinal into a control that carries the number", () => {
      const onVoterNumberClick = jest.fn();
      render(
        <NominationSignedCard
          {...BASE}
          signatureNumber={13}
          onVoterNumberClick={onVoterNumberClick}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: COPY.voterOrdinal(13) }));
      expect(onVoterNumberClick).toHaveBeenCalledWith(13);
    });

    it("leaves the line as text when there is no ordinal to share", () => {
      const onVoterNumberClick = jest.fn();
      render(
        <NominationSignedCard
          {...BASE}
          signatureNumber={0}
          onVoterNumberClick={onVoterNumberClick}
        />
      );

      expect(screen.getByText(COPY.voteConfirmedFallback)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: COPY.voteConfirmedFallback })
      ).not.toBeInTheDocument();
      expect(onVoterNumberClick).not.toHaveBeenCalled();
    });

    it("leaves the line as text when no caller can act on it", () => {
      render(<NominationSignedCard {...BASE} signatureNumber={13} />);
      expect(screen.getByText(COPY.voterOrdinal(13))).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: COPY.voterOrdinal(13) })
      ).not.toBeInTheDocument();
    });
  });

  it("makes Share the primary act", () => {
    render(<NominationSignedCard {...BASE} />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${COPY.shareLabel}$`, "i") }));
    expect(BASE.onShareClick).toHaveBeenCalledTimes(1);
  });

  /**
   * The old card's primary read "Take the next step!" -- a label that named no act, and one
   * d7 bans outright for its exclamation mark. It is an eyebrow over a Share button now.
   */
  it("no longer offers a button whose label names no act", () => {
    render(<NominationSignedCard {...BASE} />);
    expect(screen.queryByRole("button", { name: /take the next step/i })).not.toBeInTheDocument();
    expect(screen.getByText(COPY.nextStepEyebrow)).toBeInTheDocument();
  });

  describe("the secondary row (v3(c))", () => {
    it("renders only the acts it was given a handler for", () => {
      const onRecordClick = jest.fn();
      render(<NominationSignedCard {...BASE} onRecordClick={onRecordClick} />);

      expect(screen.getByRole("button", { name: COPY.recordVideo })).toBeInTheDocument();
      // `onVoiceClick` is always passed, so the write act is always offered.
      expect(screen.getByRole("button", { name: COPY.sayWhy })).toBeInTheDocument();
      // No shape handler was passed, so no lightbulb.
      expect(screen.queryByRole("button", { name: COPY.suggestTopics })).not.toBeInTheDocument();
    });

    it("routes each icon at its own act", () => {
      const onRecordClick = jest.fn();
      const onWriteClick = jest.fn();
      const onShapeClick = jest.fn();
      render(
        <NominationSignedCard
          {...BASE}
          onRecordClick={onRecordClick}
          onWriteClick={onWriteClick}
          onShapeClick={onShapeClick}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: COPY.recordVideo }));
      fireEvent.click(screen.getByRole("button", { name: COPY.sayWhy }));
      fireEvent.click(screen.getByRole("button", { name: COPY.suggestTopics }));

      expect(onRecordClick).toHaveBeenCalledTimes(1);
      expect(onWriteClick).toHaveBeenCalledTimes(1);
      expect(onShapeClick).toHaveBeenCalledTimes(1);
      // The write icon promises the write tab by name, so it must not fall through to the
      // chooser when an explicit handler exists.
      expect(BASE.onVoiceClick).not.toHaveBeenCalled();
    });

    it("falls back to the comment flow when no explicit write handler is passed", () => {
      render(<NominationSignedCard {...BASE} />);
      fireEvent.click(screen.getByRole("button", { name: COPY.sayWhy }));
      expect(BASE.onVoiceClick).toHaveBeenCalledTimes(1);
    });
  });

  describe("the backing row", () => {
    it("carries the same two controls as the sign card", () => {
      render(<NominationSignedCard {...BASE} onPledge={jest.fn()} onBoost={jest.fn()} />);
      expect(screen.getByRole("button", { name: COPY.pledgeLabel })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: COPY.boostLabel })).toBeInTheDocument();
    });

    /**
     * This card only exists for someone who has voted, so boost's card IS mounted and the
     * blocked state cannot arise here. Nothing is passed, and nothing claims otherwise.
     */
    it("never marks boost as needing a vote", () => {
      render(<NominationSignedCard {...BASE} onBoost={jest.fn()} />);
      expect(screen.getByRole("button", { name: COPY.boostLabel })).not.toHaveAttribute(
        "aria-disabled"
      );
    });

    it("shows neither control when the page offers neither", () => {
      render(<NominationSignedCard {...BASE} />);
      expect(screen.queryByRole("button", { name: COPY.pledgeLabel })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: COPY.boostLabel })).not.toBeInTheDocument();
    });
  });
});
