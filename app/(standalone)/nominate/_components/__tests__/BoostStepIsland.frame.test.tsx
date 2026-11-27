/**
 * The boost step around its static frame (`BoostStepIsland` + the frame's controls): before the
 * step's data every control renders for real, disabled and pulsing; once `PublishStepData` hands
 * the data over, Continue waits only for the viewer (signed out at once; signed in until the
 * viewer piece, `BoostViewerKnown`, names the fan, or the part answers nothing and the fields are
 * asked for). Continue writes the vote (`castBackingVoteAction`) and mounts the pay card; Back
 * finds the amount as the fan left it.
 *
 * The vote hook is real; its server action, the shallow login and the commit hook are stubbed at
 * their module boundary, the pay card is a stand-in.
 */
import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { BOOST_TAKEOVER_COPY as COPY, boostAmountPresets, OPENING_BOOST_AMOUNT_CENTS } from "@/lib/nominate/boostLogic";
import { parseFlowUrl } from "../../_lib/state";
import type { BackingViewer } from "../../_lib/backingViewer";
import { BoostActions, BoostAmountLadder, BoostIdentity, BoostPublicToggle, BoostStepIsland, BoostViewerKnown, type BoostData } from "../islands/BoostStepIsland";
import { PublishStepData, StepDataProvider } from "../islands/StepData";

let mockStatus: "in" | "out" | "pending" = "out";
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: mockStatus, viewer: null }) }));

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), prefetch: jest.fn(), refresh: jest.fn() }) }));

const mockLoadViewerPart = jest.fn();
jest.mock("../../_lib/viewerActions", () => ({ loadNominateViewerPart: (...args: unknown[]) => mockLoadViewerPart(...args) }));

const mockCastVote = jest.fn();
jest.mock("../../_lib/actions", () => ({ castBackingVoteAction: (input: unknown) => mockCastVote(input) }));
const mockShallowLogin = jest.fn();
jest.mock("@/utils/auth/shallowLoginEmail", () => ({ shallowLoginEmail: (input: unknown) => mockShallowLogin(input) }));
jest.mock("@/app/_shared/lib/fanAccessToken", () => ({ fanAccessToken: async () => null }));
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: jest.fn() }));
jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));
import { noteFlowWrite } from "../islands/flowExit";

/* The code step's stand-in: its two ways out. */
jest.mock("@/app/_shared/auth/SignInDialog", () => ({
  SignInDialog: ({ codeSentTo, onSignedIn, onClose }: { codeSentTo?: string; onSignedIn?: () => void; onClose: () => void }) => (
    <div data-testid="sign-in-dialog" data-code-sent-to={codeSentTo}>
      <button type="button" onClick={() => onSignedIn?.()}>
        code checked out
      </button>
      <button type="button" onClick={onClose}>
        close sign-in
      </button>
    </div>
  ),
}));

jest.mock("../hooks/useBoostCommit", () => ({
  useBoostCommit: () => ({ status: "idle", message: null, boost: null, checkoutOptions: null, retry: jest.fn(), preparing: false, error: null }),
}));

/* The pay card's stand-in: what the island hands it, and its way back. */
jest.mock("../islands/BoostPay", () => ({
  BoostPayCard: ({ amountCents, onBack }: { amountCents: number; onBack: () => void }) => (
    <div data-testid="boost-pay-step" data-amount={amountCents}>
      <button type="button" onClick={onBack}>
        pay-back
      </button>
    </div>
  ),
}));

const speaker = { key: "demis", slug: "demis-hassabis", profileId: "p-1", handle: null, name: "Demis Hassabis", shortName: "Demis", imageUrl: "" } as unknown as LiveSpeaker;
const show = { key: "dwarkesh", slug: "dwarkesh", id: "pod-1", name: "Dwarkesh", imageUrl: "", totals: null, domains: [] } as unknown as LiveShow;
const DATA: BoostData = { speaker, show, state: parseFlowUrl(new URLSearchParams("podcast=dwarkesh&guest=demis-hassabis"), "boost") };
const ADA: BackingViewer = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", hasVoted: false };
const VOTED = { signatureId: "s1", inviteCode: "A", signatureNumber: 1, alreadySigned: false, votedFor: { slug: "demis-hassabis", handle: null, profileId: "p-1" }, shareAlias: null };

function Harness({ data }: { data: BoostData | null }) {
  return (
    <StepDataProvider>
      {data ? <PublishStepData data={data} /> : null}
      <BoostStepIsland chip={<div data-testid="chip-slot" />}>
        <div data-testid="boost-amount-step">
          <BoostAmountLadder />
          <BoostIdentity />
          <BoostPublicToggle />
          <BoostActions />
        </div>
      </BoostStepIsland>
    </StepDataProvider>
  );
}

/** The ladder and the identity block are `next/dynamic` chunks: they render after a tick. */
async function tiles() {
  const group = await screen.findByRole("radiogroup", { name: "Boost amount" });
  return within(group).getAllByRole("radio", { hidden: true });
}

const continueButton = () => screen.getByTestId("boost-continue");

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus = "out";
  mockShallowLogin.mockResolvedValue({ status: "signed_in" });
  mockCastVote.mockResolvedValue({ success: true, data: VOTED });
});

describe("before the step's data", () => {
  it("renders every control pending: tiles, toggle and Continue disabled and busy, Back a span", async () => {
    render(<Harness data={null} />);
    const all = await tiles();
    expect(all.length).toBe(boostAmountPresets().length + 1);
    for (const tile of all) {
      expect(tile).toBeDisabled();
      expect(tile).toHaveAttribute("aria-busy", "true");
    }
    const toggle = screen.getByTestId("boost-public-toggle");
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("aria-busy", "true");
    expect(continueButton()).toBeDisabled();
    expect(continueButton()).toHaveAttribute("aria-busy", "true");
    const back = screen.getByText(COPY.exitWithoutBoosting);
    expect(back.tagName).toBe("SPAN");
    expect(back).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("chip-slot")).toBeInTheDocument();
  });

  it("renders the identity fields as PledgeIdentityBlock, pending", async () => {
    render(<Harness data={null} />);
    const block = await screen.findByTestId("pledge-identity");
    expect(within(block).getByText(COPY.identityHeading)).toBeInTheDocument();
    for (const key of ["firstName", "lastName", "email"]) {
      const input = within(block).getByTestId(`pledge-identity-${key}`);
      expect(input).toBeDisabled();
      expect(input).toHaveAttribute("aria-busy", "true");
    }
    expect(mockLoadViewerPart).not.toHaveBeenCalled();
  });
});

describe("after PublishStepData", () => {
  it("signed out: enables the controls and Continue once the identity is typed", async () => {
    const { rerender } = render(<Harness data={null} />);
    await tiles();
    rerender(<Harness data={DATA} />);
    await waitFor(() => expect(continueButton()).not.toHaveAttribute("aria-busy"));
    for (const tile of await tiles()) expect(tile).toBeEnabled();
    expect(screen.getByTestId("boost-public-toggle")).toBeEnabled();
    expect(screen.getByRole("link", { name: COPY.exitWithoutBoosting })).toBeInTheDocument();
    // The viewer is known (signed out); the fields are what Continue waits on.
    expect(continueButton()).toBeDisabled();
    expect(screen.getByText(COPY.identityIncomplete)).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("pledge-identity-firstName"), { target: { value: "Grace" } });
    fireEvent.change(screen.getByTestId("pledge-identity-lastName"), { target: { value: "Hopper" } });
    fireEvent.change(screen.getByTestId("pledge-identity-email"), { target: { value: "grace@example.com" } });
    expect(continueButton()).toBeEnabled();
    expect(mockLoadViewerPart).not.toHaveBeenCalled();
  });

  it("signed in: Continue pends until BoostViewerKnown mounts, then is enabled with no identity asked", async () => {
    mockStatus = "in";
    const part = deferred<React.ReactNode>();
    mockLoadViewerPart.mockReturnValue(part.promise);
    render(<Harness data={DATA} />);
    await waitFor(() => expect(mockLoadViewerPart).toHaveBeenCalledWith("boost", expect.stringContaining("/nominate/boost")));
    expect(continueButton()).toBeDisabled();
    expect(continueButton()).toHaveAttribute("aria-busy", "true");

    await act(async () => part.resolve(<BoostViewerKnown viewer={ADA} />));
    await waitFor(() => expect(continueButton()).toBeEnabled());
    expect(continueButton()).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("boost-identity-known")).toHaveTextContent("Ada Lovelace");
    expect(screen.queryByText(COPY.identityIncomplete)).toBeNull();
  });

  // The toggle's line stays (nothing moves under it): a fan whose vote exists is told the choice is the boost's.
  it("signed in with a vote on record: the toggle's line says the choice applies to the boost only", async () => {
    mockStatus = "in";
    mockLoadViewerPart.mockResolvedValue(<BoostViewerKnown viewer={{ ...ADA, hasVoted: true }} />);
    render(<Harness data={DATA} />);
    expect(await screen.findByTestId("boost-public-voted")).toHaveTextContent(COPY.publicToggleVotedNote);
    expect(screen.queryByText(COPY.publicToggleVoteNote)).toBeNull();
  });

  it("signed in, the viewer part answering null: the fields are asked for", async () => {
    mockStatus = "in";
    mockLoadViewerPart.mockResolvedValue(null);
    render(<Harness data={DATA} />);
    await waitFor(() => expect(continueButton()).not.toHaveAttribute("aria-busy"));
    expect(continueButton()).toBeDisabled();
    expect(screen.getByText(COPY.identityIncomplete)).toBeInTheDocument();
    const firstName = await screen.findByTestId("pledge-identity-firstName");
    expect(firstName).toBeEnabled();
    expect(screen.queryByTestId("boost-identity-known")).toBeNull();
  });
});

describe("Continue and Back", () => {
  it("writes the vote, then mounts the pay card; Back keeps the amount", async () => {
    mockStatus = "in";
    mockLoadViewerPart.mockResolvedValue(<BoostViewerKnown viewer={ADA} />);
    render(<Harness data={DATA} />);
    await waitFor(() => expect(continueButton()).toBeEnabled());

    const presets = boostAmountPresets();
    const pick = presets.findIndex((cents) => cents !== OPENING_BOOST_AMOUNT_CENTS);
    fireEvent.click((await tiles())[pick]);
    expect((await tiles())[pick]).toHaveAttribute("aria-checked", "true");

    fireEvent.click(continueButton());
    const pay = await screen.findByTestId("boost-pay-step");
    expect(mockCastVote).toHaveBeenCalledTimes(1);
    expect(mockCastVote).toHaveBeenCalledWith(expect.objectContaining({ podcast: "dwarkesh", guest: "demis-hassabis", kind: "boost", isPublic: true }));
    expect(mockShallowLogin).not.toHaveBeenCalled();
    expect(pay).toHaveAttribute("data-amount", String(presets[pick]));

    fireEvent.click(screen.getByRole("button", { name: "pay-back" }));
    expect(screen.queryByTestId("boost-pay-step")).toBeNull();
    expect((await tiles())[pick]).toHaveAttribute("aria-checked", "true");
    // The vote is written: the public-name choice is frozen, and Continue goes on without a second write.
    expect(screen.getByTestId("boost-public-locked")).toHaveTextContent(COPY.publicToggleLockedNote);
    expect(screen.getByTestId("boost-public-toggle")).toBeDisabled();
    fireEvent.click(continueButton());
    await screen.findByTestId("boost-pay-step");
    expect(mockCastVote).toHaveBeenCalledTimes(1);
  });

  it("signed in with a vote on record: writes nothing, and Back's locked note says the earlier vote is unchanged", async () => {
    mockStatus = "in";
    mockLoadViewerPart.mockResolvedValue(<BoostViewerKnown viewer={{ ...ADA, hasVoted: true }} />);
    render(<Harness data={DATA} />);
    await waitFor(() => expect(continueButton()).toBeEnabled());
    fireEvent.click(continueButton());
    await screen.findByTestId("boost-pay-step");
    fireEvent.click(screen.getByRole("button", { name: "pay-back" }));
    expect(screen.getByTestId("boost-public-locked")).toHaveTextContent(COPY.publicToggleVotedLockedNote);
    expect(screen.queryByText(COPY.publicToggleLockedNote)).toBeNull();
    expect(screen.getByTestId("boost-public-toggle")).toBeDisabled();
    expect(mockCastVote).not.toHaveBeenCalled();
  });

  it("signed out, the address had voted already: Back's locked note says the earlier vote is unchanged", async () => {
    mockCastVote.mockResolvedValue({ success: true, data: { ...VOTED, alreadySigned: true } });
    render(<Harness data={DATA} />);
    fireEvent.change(await screen.findByTestId("pledge-identity-firstName"), { target: { value: "Grace" } });
    fireEvent.change(screen.getByTestId("pledge-identity-lastName"), { target: { value: "Hopper" } });
    fireEvent.change(screen.getByTestId("pledge-identity-email"), { target: { value: "grace@example.com" } });
    await waitFor(() => expect(continueButton()).toBeEnabled());
    fireEvent.click(continueButton());
    await screen.findByTestId("boost-pay-step");
    expect(mockCastVote).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "pay-back" }));
    expect(screen.getByTestId("boost-public-locked")).toHaveTextContent(COPY.publicToggleVotedLockedNote);
    expect(screen.getByTestId("boost-public-toggle")).toBeDisabled();
  });

  it("signed out: mints the shallow session from the typed fields before the vote", async () => {
    render(<Harness data={DATA} />);
    fireEvent.change(await screen.findByTestId("pledge-identity-firstName"), { target: { value: "Grace" } });
    fireEvent.change(screen.getByTestId("pledge-identity-lastName"), { target: { value: "Hopper" } });
    fireEvent.change(screen.getByTestId("pledge-identity-email"), { target: { value: "grace@example.com" } });
    await waitFor(() => expect(continueButton()).toBeEnabled());
    fireEvent.click(continueButton());
    await screen.findByTestId("boost-pay-step");
    expect(mockShallowLogin).toHaveBeenCalledTimes(1);
    expect(mockCastVote).toHaveBeenCalledWith(expect.objectContaining({ kind: "boost", firstName: "Grace", lastName: "Hopper" }));
  });
});

/*
 * The exits' write mark (`flowExit.ts`): a typed email with an account gets a code; the code
 * checking out is a sign-in, a write for the exits (the caller's page shows the fan signed out),
 * marked before the vote it unlocks. Closing the code step marks nothing.
 */
describe("the code step's sign-in mark", () => {
  async function typeIdentityAndContinue() {
    mockShallowLogin.mockResolvedValue({ status: "code_sent", email: "grace@example.com", message: "We sent you a code." });
    render(<Harness data={DATA} />);
    fireEvent.change(await screen.findByTestId("pledge-identity-firstName"), { target: { value: "Grace" } });
    fireEvent.change(screen.getByTestId("pledge-identity-lastName"), { target: { value: "Hopper" } });
    fireEvent.change(screen.getByTestId("pledge-identity-email"), { target: { value: "grace@example.com" } });
    await waitFor(() => expect(continueButton()).toBeEnabled());
    fireEvent.click(continueButton());
    return screen.findByTestId("sign-in-dialog");
  }

  it("is set when the code checks out (continueAfterCode), before the vote it unlocks lands", async () => {
    const vote = deferred<unknown>();
    mockCastVote.mockReturnValue(vote.promise);
    expect(await typeIdentityAndContinue()).toHaveAttribute("data-code-sent-to", "grace@example.com");
    expect(mockCastVote).not.toHaveBeenCalled();
    expect(noteFlowWrite).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "code checked out" }));
    await waitFor(() => expect(mockCastVote).toHaveBeenCalledTimes(1));
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);

    // The vote landing is its own write.
    await act(async () => vote.resolve({ success: true, data: VOTED }));
    await screen.findByTestId("boost-pay-step");
    expect(noteFlowWrite).toHaveBeenCalledTimes(2);
  });

  it("is not set when the code step is closed", async () => {
    await typeIdentityAndContinue();
    fireEvent.click(screen.getByRole("button", { name: "close sign-in" }));
    await waitFor(() => expect(screen.queryByTestId("sign-in-dialog")).toBeNull());
    expect(noteFlowWrite).not.toHaveBeenCalled();
    expect(mockCastVote).not.toHaveBeenCalled();
  });
});
