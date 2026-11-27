import "@testing-library/jest-dom";
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { speakerFromWebPerson } from "@/lib/nominate/logic";
import { parseFlowUrl } from "../../_lib/state";

/**
 * BLD-2544: Skip on a web-search guest "kept reloading the page".
 *
 * A web pick lives in the URL as ws/wk/wn/wi, not `guest`. The commit mints the
 * real profile and writes the vote against it, but the Rally link was built from
 * the same URL, so the server rebuilt the speaker from the web params (no slug,
 * no profile id), could not find the vote, and Rally redirected back to the
 * comment step. The link has to name the profile the vote was cast for.
 */

const push = jest.fn();
const prefetch = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, prefetch }) }));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userInfo: { id: "fan-1", email: "fan@example.com" } }),
}));
jest.mock("@/app/_shared/share/useCatalystResearch", () => ({
  pairCatalystRef: () => null,
  requestCatalystResearch: jest.fn(),
}));
jest.mock("../islands/VotedOverlay", () => ({
  VotedOverlay: ({ onDone }: { onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      overlay done
    </button>
  ),
}));

const toastError = jest.fn();
jest.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args), success: jest.fn(), warning: jest.fn() } }));

const castVoteAction = jest.fn();
const saveVoteCommentAction = jest.fn();
jest.mock("../../_lib/actions", () => ({
  saveVoteCommentAction: (...args: unknown[]) => saveVoteCommentAction(...args),
}));
jest.mock("@/app/_shared/votes/actions", () => ({
  castVoteAction: (...args: unknown[]) => castVoteAction(...args),
}));
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: jest.fn(), referrerCode: () => null }));
/** The action's answer for a vote that landed on `who`. */
const voted = (who: { slug: string | null; profileId?: string | null }, alreadySigned = false) => ({
  success: true,
  data: { signatureId: SIG_ID, inviteCode: null, signatureNumber: 1, alreadySigned, votedFor: { slug: who.slug, handle: null, profileId: who.profileId }, shareAlias: null },
});

/** The action's answer for a web pick that matched profiles already on dLogos. */
const needsReview = (existing: { slug: string; name: string }[]) => ({
  success: false,
  error: "needs_review",
  message: "They already have a dLogos profile.",
  data: { existing },
});

// A signed-out visitor (the hint said so): the controls go once the step's data is published.
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: "out", viewer: null }) }));

import { renderShape } from "./shapeHarness";

const show: LiveShow = {
  key: "the-peel-with-turner-novak",
  slug: "the-peel-with-turner-novak",
  id: "04b431d8-07d7-4490-a4ad-12dd37299e5e",
  name: "The Peel with Turner Novak",
  imageUrl: "",
  totals: null,
  domains: [],
} as unknown as LiveShow;

const minted: LiveSpeaker = {
  key: "siqi-chen-1a2b3c",
  slug: "siqi-chen-1a2b3c",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: null,
  name: "Siqi Chen",
  shortName: "Siqi",
  imageUrl: "",
  openCount: null,
  totalVotes: null,
};

const SIG = "22222222-2222-4222-8222-222222222222";
const SIG_ID = SIG;

function mount(speaker: LiveSpeaker, search: Record<string, string>) {
  return renderShape(
    {
      variant: "vote",
      entryKind: "nominate",
      speaker,
      show,
      existing: null,
      awaitsViewer: false,
      backHref: null,
      rallyState: parseFlowUrl({ podcast: show.slug, step: "comment", ...search }),
    },
    { mode: "write" },
  );
}

async function skipAndFinishOverlay() {
  fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
  fireEvent.click(await screen.findByRole("button", { name: "overlay done" }));
  await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  return new URL(push.mock.calls[0][0] as string, "https://dlogos.test");
}

beforeEach(() => {
  push.mockClear();
  prefetch.mockClear();
  castVoteAction.mockReset();
  saveVoteCommentAction.mockReset();
  toastError.mockReset();
});

describe("CommentStepIsland: a web-search guest reaches Rally (BLD-2544)", () => {
  it("names the minted profile on the Rally link and drops the web pick", async () => {
    const webPick = speakerFromWebPerson(
      { person_key: "siqi-chen", name: "Siqi Chen", image_url: "" },
      "search-1",
    );
    castVoteAction.mockResolvedValue(voted(minted));

    mount(webPick, { ws: "search-1", wk: "siqi-chen", wn: "Siqi Chen" });
    const url = await skipAndFinishOverlay();

    expect(url.pathname).toBe("/nominate/rally");
    expect(url.searchParams.get("sig")).toBe(SIG);
    expect(url.searchParams.get("guest")).toBe(minted.slug);
    for (const webParam of ["ws", "wk", "wn", "wi"]) expect(url.searchParams.has(webParam)).toBe(false);
    // A prefetch while the beat plays names the very page the fan lands on (docs/routes/nominate.md, pillar 8).
    for (const [href] of prefetch.mock.calls) expect(href).toBe(push.mock.calls[0][0]);
  });

  it("leaves a guest already on dLogos exactly as the URL named them", async () => {
    castVoteAction.mockResolvedValue(voted(minted));

    mount(minted, { guest: minted.slug as string });
    const url = await skipAndFinishOverlay();

    expect(url.searchParams.get("guest")).toBe(minted.slug);
    expect(url.searchParams.get("sig")).toBe(SIG);
  });
});

/*
 * A web pick that turned out to be someone already on dLogos (the mint's
 * existing_candidates, which `castVoteAction` returns as `needs_review` with the candidates). It is
 * the PROFILE that exists — the toast must not read as a nomination that exists — and
 * it hands the fan the way out instead of a dead end.
 */
describe("CommentStepIsland: a web pick that already has a profile", () => {
  const webPick = speakerFromWebPerson({ person_key: "brian-lowenstein", name: "Brian Lowenstein", image_url: "" }, "search-2");
  const web = { ws: "search-2", wk: "brian-lowenstein", wn: "Brian Lowenstein" };

  it("says the profile exists and switches the vote onto it", async () => {
    castVoteAction.mockResolvedValue(needsReview([{ slug: "brian-lowenstein-16b624", name: "Brian Lowenstein" }]));
    mount(webPick, web);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));

    const [title, options] = toastError.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }];
    expect(title).toBe("Brian Lowenstein already has a dLogos profile");
    expect(options.action.label).toBe("Use their profile");
    options.action.onClick();
    const url = new URL(push.mock.calls[0][0] as string, "https://dlogos.test");
    expect(url.searchParams.get("guest")).toBe("brian-lowenstein-16b624");
    expect(url.pathname).toBe("/nominate/comment");
    for (const webParam of ["ws", "wk", "wn"]) expect(url.searchParams.has(webParam)).toBe(false);
  });

  it("with several candidates, says so and offers none of them", async () => {
    castVoteAction.mockResolvedValue(
      needsReview([
        { slug: "brian-l-1", name: "Brian L" },
        { slug: "brian-l-2", name: "Brian L" },
      ]),
    );
    mount(webPick, web);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));

    const [title, options] = toastError.mock.calls[0] as [string, { action?: unknown }];
    expect(title).toBe("Brian Lowenstein already has a dLogos profile");
    expect(options.action).toBeUndefined();
    expect(push).not.toHaveBeenCalled();
  });
});
