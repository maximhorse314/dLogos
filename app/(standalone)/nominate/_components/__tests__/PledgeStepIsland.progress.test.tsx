/**
 * The press's checklist, driven call by call.
 *
 * Every line under the pledge button must follow a real part of the press, never a timer. The
 * card check, the vote, Stripe's confirm and the verdict are each held here as a promise the test
 * resolves on its own, and after each one the list must show exactly the parts that finished.
 */
import React, { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { parseFlowUrl } from "../../_lib/state";
import { PledgeStepIsland } from "../islands/PledgeStepIsland";

interface Held<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Held<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

type CardResult = { error?: { message: string } | null };

const held = {} as {
  submit: Held<CardResult>;
  vote: Held<boolean>;
  confirmSetup: Held<CardResult>;
  verdict: Held<void>;
};

jest.mock("@stripe/stripe-js/pure", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));

/* One Stripe and one elements per test file, as Stripe's hooks return the same instances every render. */
jest.mock("@stripe/react-stripe-js", () => {
  const stripe = { confirmSetup: () => held.confirmSetup.promise };
  const elements = { submit: () => held.submit.promise };
  return {
    Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    PaymentElement: ({ onReady }: { onReady?: () => void }) => {
      useEffect(() => {
        onReady?.();
      }, [onReady]);
      return <div data-testid="payment-element" />;
    },
    useStripe: () => stripe,
    useElements: () => elements,
  };
});

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }) }));
jest.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
jest.mock("../PairChip", () => ({ PairChip: () => <div data-testid="pair-chip" /> }));

/* The step's lazy parts (`pledgeLazy.tsx`, `next/dynamic`) resolve after a tick; here they are the modules themselves, synchronous. */
jest.mock("../islands/pledgeLazy", () => ({
  PledgeCardForm: jest.requireActual("../islands/PledgeCardFields").PledgeCardForm,
  PledgeProgress: jest.requireActual("../islands/PledgeProgress").PledgeProgress,
  PledgeCelebration: jest.requireActual("../islands/PledgeCelebration").PledgeCelebration,
  preloadPledgeCelebration: () => undefined,
  RecentPledgeLine: jest.requireActual("../islands/RecentPledgeLine").RecentPledgeLine,
  FeeTooltip: jest.requireActual("../islands/PledgeTooltips").FeeTooltip,
  NameChoiceTooltip: jest.requireActual("../islands/PledgeTooltips").NameChoiceTooltip,
}));

const beneficiary = {
  organization: { id: "org-1", name: "Girls Who Code", ein: "12-3456789", website_url: "https://girlswhocode.com", display_description: "Closing the gender gap in tech.", image_url: null },
  assignment_id: "assign-1",
  set_by_role: "admin" as const,
};

/* The hook's body is out of scope: `commit` calls the step's confirm (Stripe), then waits on the verdict. */
const commit = jest.fn(async (confirmWithSecret: (secret: string) => Promise<CardResult>) => {
  await confirmWithSecret("seti_secret");
  // Held open either way, so a test can see what the list says right after Stripe answers.
  await held.verdict.promise;
  return null;
});

jest.mock("../hooks/usePledgeCommit", () => ({
  usePledgeCommit: () => ({
    status: "idle",
    canSubmit: true,
    submitting: false,
    message: null,
    error: null,
    beneficiaryState: { status: "ready", beneficiary },
    beneficiary,
    pickBeneficiary: jest.fn(),
    commit,
  }),
}));

const voteState = { hasExistingVote: false };

jest.mock("../hooks/useBackingVote", () => ({
  useBackingVote: () => ({
    status: "idle",
    message: null,
    working: false,
    needsIdentity: false,
    hasExistingVote: voteState.hasExistingVote,
    ensure: () => held.vote.promise,
  }),
}));

jest.mock("@/hooks/useOtpVerification", () => ({
  useOtpVerification: () => ({
    showOtpInput: false,
    isLoading: false,
    error: null,
    requestOtp: jest.fn(),
    verifyOtp: jest.fn(),
    resetOtpState: jest.fn(),
  }),
}));

const speaker = { key: "d", slug: "demis-hassabis", profileId: "p1", handle: "demishassabis", name: "Demis Hassabis", shortName: "Demis", imageUrl: "" } as unknown as LiveSpeaker;
const show = { key: "w", slug: "dwarkesh", id: "00000000-0000-4000-8000-000000000001", name: "Dwarkesh Podcast", imageUrl: "", pledgeAmounts: null } as unknown as LiveShow;

function renderIsland() {
  return render(
    <PledgeStepIsland
      data={{
        hostname: "localhost",
        speaker,
        show,
        entryKind: "pledge",
        stats: null,
        beneficiary: { status: "ready", beneficiary },
        state: parseFlowUrl(new URLSearchParams("podcast=dwarkesh&guest=demis-hassabis"), "pledge"),
        afterStep: "rally",
      }}
      viewer={{ firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", hasVoted: false }}
    />,
  );
}

const lineStates = () =>
  Array.from(screen.getByTestId("pledge-progress").querySelectorAll("li")).map(
    (li) => `${li.getAttribute("data-phase")}:${li.getAttribute("data-state")}`,
  );

async function press() {
  renderIsland();
  await waitFor(() => expect(screen.getByTestId("pledge-press")).toBeEnabled());
  fireEvent.click(screen.getByTestId("pledge-press"));
}

beforeEach(() => {
  held.submit = deferred();
  held.vote = deferred();
  held.confirmSetup = deferred();
  held.verdict = deferred();
  voteState.hasExistingVote = false;
  commit.mockClear();
});

describe("the checklist under the pledge button", () => {
  it("is empty before the press", async () => {
    renderIsland();
    await waitFor(() => expect(screen.getByTestId("pledge-press")).toBeEnabled());
    expect(lineStates()).toEqual([]);
    expect(screen.queryByTestId("pledge-press-spinner")).toBeNull();
  });

  it("ticks each line only when its call resolves: card, vote, save, confirm", async () => {
    await press();
    expect(lineStates()).toEqual(["card:active", "vote:pending", "save:pending", "confirm:pending"]);
    expect(screen.getByTestId("pledge-press-spinner")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your card.");

    await act(async () => held.submit.resolve({}));
    expect(lineStates()).toEqual(["card:done", "vote:active", "save:pending", "confirm:pending"]);
    expect(screen.getByRole("status")).toHaveTextContent("Recording your vote.");
    expect(commit).not.toHaveBeenCalled();

    await act(async () => held.vote.resolve(true));
    expect(lineStates()).toEqual(["card:done", "vote:done", "save:active", "confirm:pending"]);
    expect(commit).toHaveBeenCalledTimes(1);

    await act(async () => held.confirmSetup.resolve({}));
    expect(lineStates()).toEqual(["card:done", "vote:done", "save:done", "confirm:active"]);
    const list = within(screen.getByTestId("pledge-progress"));
    expect(list.getByText("Card checked")).toBeInTheDocument();
    expect(list.getByText("Vote recorded")).toBeInTheDocument();
    expect(list.getByText("Pledge saved")).toBeInTheDocument();
    expect(list.getByText("Waiting for confirmation")).toBeInTheDocument();

    await act(async () => held.verdict.resolve());
    expect(lineStates()).toEqual([]);
  });

  it("has no vote line when the fan already voted", async () => {
    voteState.hasExistingVote = true;
    await press();
    expect(lineStates()).toEqual(["card:active", "save:pending", "confirm:pending"]);
    await act(async () => held.submit.resolve({}));
    expect(lineStates()).toEqual(["card:done", "save:active", "confirm:pending"]);
  });

  it("clears on a card the form rejects and shows the card's own sentence, so the fan can press again", async () => {
    await press();
    await act(async () => held.submit.resolve({ error: { message: "Your card number is incomplete." } }));
    expect(lineStates()).toEqual([]);
    expect(screen.getByText("Your card number is incomplete.")).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("pledge-press")).toBeEnabled());
  });

  it("clears when the vote is refused and never starts the pledge", async () => {
    await press();
    await act(async () => held.submit.resolve({}));
    await act(async () => held.vote.resolve(false));
    expect(lineStates()).toEqual([]);
    expect(commit).not.toHaveBeenCalled();
  });

  it("does not tick the save line when Stripe declines the card", async () => {
    await press();
    await act(async () => held.submit.resolve({}));
    await act(async () => held.vote.resolve(true));
    await act(async () => held.confirmSetup.resolve({ error: { message: "Your card was declined." } }));
    expect(lineStates()).toEqual(["card:done", "vote:done", "save:active", "confirm:pending"]);
    await act(async () => held.verdict.resolve());
    expect(lineStates()).toEqual([]);
  });
});
