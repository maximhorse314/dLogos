/**
 * The nomination's own admin-uploaded cards, threaded through to the deck AND
 * to the link a fan actually shares.
 *
 * The deck (the one share carousel) is stubbed (its own suite, ShareImageCarousel.test.tsx,
 * owns loading and readiness); `shareCardSlides` is the REAL module — these tests
 * assert what the step does with a custom slide once one exists (the deck's
 * own presence/order/absence rules are pinned separately, in
 * shareCard.custom.test.ts).
 */
import React from "react";
import { renderRally as renderRallyStep, type RallyInput } from "./rallyHarness";
import type { Payoff } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";

const shareArgs: { current: { url?: string } | null } = { current: null };
// The one share carousel, stubbed: it shows the slide it is handed and reports it on screen with
// its image loaded (`ready`), so the link may name it; `loaded.current = false` holds it back.
const loaded = { current: true };
// ViewerProvider imports the viewer's Server Action module, whose session read awaits `connection()`; jsdom cannot load `next/server`.
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/share/ShareImageCarousel", () => {
  const ReactActual = jest.requireActual("react") as typeof React;
  type Slide = { key: string; token?: string | null };
  return {
    ShareImageCarousel: ({ slides, index = 0, onShown }: { slides: Slide[]; index?: number; onShown?: (s: unknown) => void }) => {
      const slide = slides[index];
      ReactActual.useEffect(() => {
        if (slide) onShown?.({ index, slide, ready: loaded.current, token: slide.token ?? null });
      }, [slide?.key, index]);
      return <div data-testid="rally-card" data-slides={slides.map((s) => s.key).join(",")} data-index={index} />;
    },
  };
});
jest.mock("next/navigation", () => jest.requireActual("./rallyMocks").navigationMock);
jest.mock("@/app/_shared/share/useCatalystResearch", () => jest.requireActual("./rallyMocks").catalystResearchMock);
jest.mock("@/hooks/useShare", () => ({
  useShare: (args: { url?: string }) => {
    shareArgs.current = args;
    return { share: jest.fn(), copied: false, canNativeShare: false };
  },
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

function renderRally(over: Partial<RallyInput> = {}) {
  shareArgs.current = null;
  return renderRallyStep({ speaker, show, payoff, ...over });
}

/*
 * THE LINK NAMES THE CARD ON SCREEN. A custom slide already has an object in
 * storage under `c{slot}` — the exact param the guest page's own og:image
 * chain and hero carousel resolve — so sharing from it needs no upload, just
 * the param on the link (see `backerCardShareParam` for the backer family's
 * own version of this).
 */
describe("Rally offers the nomination's own curated cards", () => {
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

  it("names no card until its image exists (the plain link until then)", () => {
    loaded.current = false;
    renderRally({ customCards: CUSTOM_CARDS, initialCardId: "custom-4" });
    loaded.current = true;
    expect(shareArgs.current?.url).not.toMatch(/[?&]t=/);
  });

  it("never mints a ?t= for a nomination with no curated cards", () => {
    renderRally({});
    expect(shareArgs.current?.url).not.toMatch(/[?&]t=/);
  });
});
