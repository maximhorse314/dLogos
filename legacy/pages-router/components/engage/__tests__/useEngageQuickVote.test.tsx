import "@testing-library/jest-dom";
import React from "react";
import { render, act } from "@testing-library/react";

const mockedPostNominationSignature = jest.fn();
jest.mock("@/lib/nomination/postNominationSignature", () => ({
  __esModule: true,
  postNominationSignature: (...args: unknown[]) => mockedPostNominationSignature(...args),
  /*
   * Reproduced rather than required-actual: the real module reaches `utils/auth`,
   * which constructs the supabase client at import, which is why this whole module is
   * mocked in the first place. The derivation itself (slug first, bare lowercased
   * handle as the legacy fallback) is pinned against the real implementation in
   * components/engage/__tests__/speakerIdentifier.test.ts.
   */
  speakerIdentifier: (speaker: { slug?: string; x_handle?: string }) =>
    speaker.slug ?? (speaker.x_handle ? speaker.x_handle.replace(/^@/, "").toLowerCase() : null),
}));

jest.mock("sonner", () => ({
  toast: { error: jest.fn(), success: jest.fn() },
}));

/*
 * The new flow's shell, captured rather than rendered: the real one pulls the
 * whole flow (Stripe, the live rails, the supabase client at module load) and
 * this suite is about which entry the hook opens with, not what the flow
 * itself renders.
 */
const mockNominateModalProps: { current: Record<string, unknown> | null } = { current: null };
jest.mock("@/components/nominate/NominateModal", () => ({
  __esModule: true,
  NominateModal: (props: Record<string, unknown>) => {
    mockNominateModalProps.current = props;
    return null;
  },
}));

import { useEngageQuickVote } from "../useEngageQuickVote";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";

type Trigger = ReturnType<typeof useEngageQuickVote>["trigger"];
type OpenModal = ReturnType<typeof useEngageQuickVote>["openModal"];

function nominateModalProps() {
  return mockNominateModalProps.current as {
    open?: boolean;
    entry?: { kind: string };
    config?: EngageOpenConfig;
    onVoteCommitted?: (speaker: unknown, show: unknown, signature?: unknown) => void;
    onVoiceSaved?: (comment: string) => void;
  } | null;
}

function Harness({ onReady, onVoteSuccess, onCommentSaved }: {
  onReady: (fns: { trigger: Trigger; openModal: OpenModal }) => void;
  onVoteSuccess?: (target: unknown, signature?: unknown) => void;
  onCommentSaved?: () => void;
}) {
  const { trigger, openModal, modal } = useEngageQuickVote({ onVoteSuccess, onCommentSaved });
  React.useEffect(() => {
    onReady({ trigger, openModal });
  }, [onReady, trigger, openModal]);
  return <>{modal}</>;
}

const speaker = { id: "n1", x_handle: "@guest" } as unknown as UserIdentity;
const podcast = { id: "p1" } as unknown as Podcast;

beforeEach(() => {
  mockedPostNominationSignature.mockReset();
  mockNominateModalProps.current = null;
  window.localStorage.clear();
});

/**
 * Every nomination card's Vote button comes through this hook. It mounts its
 * own `NominateModal` locally — no shared provider, no legacy modal — so
 * these pin the shape it hands the flow.
 */
describe("useEngageQuickVote — opens the nominate flow's quick/voted entries", () => {
  it("trigger opens the flow's quick entry without posting anything", async () => {
    let fns: { trigger: Trigger; openModal: OpenModal } | null = null;
    render(<Harness onReady={(f) => { fns = f; }} />);
    await act(async () => {
      fns!.trigger({ speaker, podcast });
    });

    expect(nominateModalProps()?.open).toBe(true);
    expect(nominateModalProps()?.entry).toEqual({ kind: "quick" });
    // Nothing posted on open: the vote is written at the comment commit.
    expect(mockedPostNominationSignature).not.toHaveBeenCalled();
  });

  /*
   * THE PAIR MUST ARRIVE LOCKED. A quick entry with half a pairing degrades to
   * the picker, which for a card vote means the fan is asked to choose
   * something they already chose by pressing that card's button.
   */
  it("hands the flow both sides of the pair the card supplied", () => {
    let fns: { trigger: Trigger; openModal: OpenModal } | null = null;
    render(<Harness onReady={(f) => { fns = f; }} />);
    act(() => {
      fns!.trigger({ speaker, podcast });
    });

    const config = nominateModalProps()?.config;
    expect(config?.intent).toBe(ENGAGE_INTENTS.QUICK_VOTE);
    expect(config?.initialSpeaker).toBe(speaker);
    expect(config?.initialPodcast).toBe(podcast);
  });

  /*
   * `openModal` is a vote the CALLER already posted. It must open the
   * already-voted entry, which attaches words to that signature; the quick
   * entry would cast a second vote.
   */
  it("opens the already-voted entry for a vote posted elsewhere", async () => {
    let fns: { trigger: Trigger; openModal: OpenModal } | null = null;
    render(<Harness onReady={(f) => { fns = f; }} />);
    await act(async () => {
      fns!.openModal({ speaker, podcast });
    });

    expect(nominateModalProps()?.entry).toEqual({ kind: "voted" });
    expect(mockedPostNominationSignature).not.toHaveBeenCalled();
  });

  it("reports the committed signature to onVoteSuccess in the caller's own shape", async () => {
    const onVoteSuccess = jest.fn();
    let fns: { trigger: Trigger; openModal: OpenModal } | null = null;
    render(<Harness onReady={(f) => { fns = f; }} onVoteSuccess={onVoteSuccess} />);
    await act(async () => {
      fns!.trigger({ speaker, podcast });
    });

    const signature = { id: "sig-9", invite_code: "REF9", first_name: "Fan", signature_number: 7 };
    await act(async () => {
      nominateModalProps()?.onVoteCommitted?.({ key: "x" }, { slug: "y" }, signature);
    });

    expect(onVoteSuccess).toHaveBeenCalledTimes(1);
    expect(onVoteSuccess.mock.calls[0][0]).toEqual({ speaker, podcast });
    expect(onVoteSuccess.mock.calls[0][1]).toBe(signature);
  });

  it("routes a saved comment to onCommentSaved, which is what it is", async () => {
    const onCommentSaved = jest.fn();
    let fns: { trigger: Trigger; openModal: OpenModal } | null = null;
    render(
      <Harness onReady={(f) => { fns = f; }} onCommentSaved={onCommentSaved} />
    );
    await act(async () => {
      fns!.openModal({ speaker, podcast });
    });
    await act(async () => {
      nominateModalProps()?.onVoiceSaved?.("Because it matters.");
    });

    expect(onCommentSaved).toHaveBeenCalledTimes(1);
  });
});
