import { useCallback, useMemo, useState } from "react";
import { nextDeepenStep, tallyDecisions } from "./deckLogic";
import type { DeckPhase, DeepenState, MatchAction, MatchDecision, MatchItem } from "./types";

/** How many cards you get in one run before the recap. */
export const DEFAULT_RUN_SIZE = 10;
/** "Keep swiping" adds this many more. */
const EXTEND_BY = 4;
/** An all-in swipe commits this much before the fan touches the pledge step. */
const ALL_IN_DEFAULT_USD = 25;

interface UseMatchDeckOptions {
  runSize?: number;
}

/**
 * The deck's whole state machine. A swipe records its decision immediately, so
 * the tally and history update the moment the card leaves — the deepen flow
 * then *amends* that decision rather than creating it. That ordering is what
 * lets someone dismiss the flow without losing their vote.
 */
export function useMatchDeck(deck: MatchItem[], options: UseMatchDeckOptions = {}) {
  const runSize = options.runSize ?? DEFAULT_RUN_SIZE;

  const [cursor, setCursor] = useState(0);
  const [decisions, setDecisions] = useState<MatchDecision[]>([]);
  const [deepen, setDeepen] = useState<DeepenState | null>(null);
  const [size, setSize] = useState(() => Math.min(runSize, deck.length));

  const current = deck[cursor];
  const phase: DeckPhase = !deepen && (cursor >= size || !current) ? "summary" : "deck";

  /** The visible stack — the top card plus the three peeking behind it. */
  const stack = useMemo(() => deck.slice(cursor, cursor + 4), [deck, cursor]);
  const tally = useMemo(() => tallyDecisions(decisions), [decisions]);

  const decide = useCallback(
    (action: MatchAction) => {
      const item = deck[cursor];
      if (!item || deepen) return;

      const isBacking = action === "vote" || action === "allIn";
      setDecisions((prev) => [
        ...prev,
        {
          itemId: item.id,
          action,
          pledgedUsd: action === "allIn" ? ALL_IN_DEFAULT_USD : 0,
          commented: false,
          rallied: false,
        },
      ]);
      setCursor((c) => c + 1);

      if (isBacking) {
        setDeepen({
          itemId: item.id,
          action,
          // All-in already said "I'm serious" — open on the pledge, not the comment.
          step: action === "allIn" ? "pledge" : "comment",
          comment: "",
          pledgedUsd: action === "allIn" ? ALL_IN_DEFAULT_USD : null,
          rallied: [],
        });
      }
    },
    [cursor, deck, deepen]
  );

  const patchDeepen = useCallback((patch: Partial<DeepenState>) => {
    setDeepen((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const advanceDeepen = useCallback(() => {
    setDeepen((prev) => {
      if (!prev) return prev;
      const next = nextDeepenStep(prev.step);
      return next ? { ...prev, step: next } : prev;
    });
  }, []);

  /**
   * Fold whatever the fan entered back onto their decision and close. Called
   * both on "finish" and on "keep swiping" — a dismissed flow still keeps a
   * pledge they'd already picked, which is why this isn't gated on `finished`.
   */
  const closeDeepen = useCallback(() => {
    setDeepen((prev) => {
      if (!prev) return prev;
      setDecisions((ds) =>
        ds.map((d) =>
          d.itemId === prev.itemId
            ? {
                ...d,
                pledgedUsd: prev.pledgedUsd ?? 0,
                commented: prev.comment.trim().length > 0,
                rallied: prev.rallied.length > 0,
              }
            : d
        )
      );
      return null;
    });
  }, []);

  const undo = useCallback(() => {
    setDecisions((prev) => prev.slice(0, -1));
    setCursor((c) => Math.max(0, c - 1));
    setDeepen(null);
  }, []);

  /** Pull more cards in after the recap, if the deck has any left. */
  const extend = useCallback(() => {
    setSize((s) => Math.min(deck.length, s + EXTEND_BY));
  }, [deck.length]);

  const remaining = deck.length - size;

  return {
    current,
    stack,
    cursor,
    size,
    phase,
    decisions,
    tally,
    deepen,
    remaining,
    decide,
    patchDeepen,
    advanceDeepen,
    closeDeepen,
    undo,
    extend,
  };
}
