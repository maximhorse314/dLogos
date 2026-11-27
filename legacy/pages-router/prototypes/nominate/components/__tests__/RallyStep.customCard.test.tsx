/**
 * The nomination's own admin-uploaded cards, threaded through to the deck AND
 * to the link a fan actually shares.
 *
 * `useShareCardDeck` is stubbed (its own suite, shareCard.deck.test.tsx, owns
 * the fetch behaviour); `shareCardSlides` is the REAL module — these tests
 * assert what the step does with a custom slide once one exists (the deck's
 * own presence/order/absence rules are pinned separately, in
 * shareCard.custom.test.ts).
 */
import React from "react";
import { render } from "@testing-library/react";
import { RallyStep } from "../Steps";
import type { Payoff } from "../logic";
import type { Show, Speaker } from "../data";

const shareArgs: { current: { url?: string } | null } = { current: null };
jest.mock("@/hooks/useShare", () => ({
  useShare: (args: { url?: string }) => {
    shareArgs.current = args;
    return { share: jest.fn(), copied: false, canNativeShare: false };
  },
}));

jest.mock("../shareCard", () => ({
  ...jest.requireActual("../shareCard"),
  useShareCardDeck: () => ({ get: () => ({ src: null, loading: false }) }),
}));

jest.mock("../PairChip", () => ({ PairChip: () => <div data-testid="pair-chip" /> }));

const speaker: Speaker = {
  key: "michael-saylor",
  slug: "michael-saylor",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "saylor",
  name: "Michael Saylor",
  shortName: "Michael",
  imageUrl: "",
  openCount: 1,
  totalVotes: 1000,
};

const show: Show = {
  key: "jre",
  slug: "the-joe-rogan-experience-684639a4",
  id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
  name: "The Joe Rogan Experience",
  imageUrl: "",
  totals: { nominations: 50, votes: 5000 },
  domains: [],
};

const payoff: Payoff = {
  kind: "join",
  headline: "Michael Saylor on The Joe Rogan Experience",
  pill: "You'd be voter #1001",
  line: "1,000 fans have already asked for this.",
  votes: 1000,
  yourVote: 1001,
  href: "/podcasts/jre/guests/saylor",
};

const CUSTOM_CARDS = [
  { slot: 4, imageUrl: "https://storage.example/share/guest/jre/saylor/c4.jpg" },
  { slot: 1, imageUrl: "https://storage.example/share/guest/jre/saylor/c1.jpg" },
];

function renderRally(over: Partial<React.ComponentProps<typeof RallyStep>> = {}) {
  shareArgs.current = null;
  return render(
    <RallyStep
      speaker={speaker}
      show={show}
      payoff={payoff}
      message={null}
      onMessage={jest.fn()}
      onContinue={jest.fn()}
      onBack={jest.fn()}
      {...over}
    />
  );
}

/*
 * THE LINK NAMES THE CARD ON SCREEN. A custom slide already has an object in
 * storage under `c{slot}` — the exact param the guest page's own og:image
 * chain and hero carousel resolve — so sharing from it needs no upload, just
 * the param on the link (see `backerCardShareParam` for the backer family's
 * own version of this).
 */
describe("RallyStep offers the nomination's own curated cards", () => {
  it("puts the card's own ?t=c{slot} on the share link when the FIRST curated card is on screen", () => {
    renderRally({ customCards: CUSTOM_CARDS, initialCardId: "custom-4" });
    expect(shareArgs.current?.url).toMatch(/[?&]t=c4(&|$)/);
  });

  /*
   * Both cards, not just the first, actually reach the deck: if `customCards`
   * were silently dropped (or only its first entry used), asking for the
   * SECOND one's id would fall back to the lead tone card and carry no `?t=`
   * at all — this is what makes that failure visible.
   */
  it("does the same for the second curated card", () => {
    renderRally({ customCards: CUSTOM_CARDS, initialCardId: "custom-1" });
    expect(shareArgs.current?.url).toMatch(/[?&]t=c1(&|$)/);
  });

  it("carries no ?t= param on a plain tone card, curated cards or not", () => {
    renderRally({ customCards: CUSTOM_CARDS, initialCardId: "tone-default" });
    expect(shareArgs.current?.url).not.toMatch(/[?&]t=/);
  });

  it("never mints a ?t= for a nomination with no curated cards", () => {
    renderRally({});
    expect(shareArgs.current?.url).not.toMatch(/[?&]t=/);
  });
});
