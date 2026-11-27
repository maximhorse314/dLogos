/**
 * The press, wired through the island.
 *
 * `PledgeSteps.test.tsx` renders the step on its own, so it cannot see what the island
 * hands it. The money-path property here lives in that hand-off: once the commit hook
 * says a pledge is in flight or already went through (`canSubmit` false), the press must
 * stay off, or a second press prepares a second pledge over a card that was saved.
 *
 * The hooks are stubbed at their own module boundary; the step and the island are real.
 */
import React, { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { parseFlowUrl } from "../../_lib/state";
import { PledgeStepIsland } from "../islands/PledgeStepIsland";
import { noteFlowWrite } from "../islands/flowExit";

jest.mock("@stripe/stripe-js/pure", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));

/* One Stripe and one elements per test file, as Stripe's hooks return the same instances every render. */
jest.mock("@stripe/react-stripe-js", () => {
  const stripe = { confirmSetup: jest.fn() };
  const elements = { submit: jest.fn(() => Promise.resolve({})) };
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
  organization: {
    id: "org-1",
    name: "Girls Who Code",
    ein: "12-3456789",
    website_url: "https://girlswhocode.com",
    display_description: "Closing the gender gap in tech.",
    image_url: null,
  },
  assignment_id: "assign-1",
  set_by_role: "admin" as const,
};

const commitState: { status: string; canSubmit: boolean; commit: jest.Mock } = {
  status: "idle",
  canSubmit: true,
  commit: jest.fn(),
};

jest.mock("../hooks/usePledgeCommit", () => ({
  usePledgeCommit: () => ({
    status: commitState.status,
    canSubmit: commitState.canSubmit,
    submitting: commitState.status === "submitting",
    message: null,
    error: null,
    beneficiaryState: { status: "ready", beneficiary },
    beneficiary,
    pickBeneficiary: jest.fn(),
    commit: commitState.commit,
  }),
}));

const voteFirstState: { needsIdentity: boolean; message: string | null } = { needsIdentity: false, message: null };

jest.mock("../hooks/useBackingVote", () => ({
  useBackingVote: () => ({
    status: "done",
    message: voteFirstState.message,
    working: false,
    needsIdentity: voteFirstState.needsIdentity,
    hasExistingVote: true,
    ensure: jest.fn(),
  }),
}));

const otpState: { showOtpInput: boolean; error: string | null; verifyOtp: jest.Mock } = { showOtpInput: false, error: null, verifyOtp: jest.fn() };

jest.mock("@/hooks/useOtpVerification", () => ({
  useOtpVerification: () => ({
    showOtpInput: otpState.showOtpInput,
    isLoading: false,
    error: otpState.error,
    requestOtp: jest.fn(),
    verifyOtp: (code: string) => otpState.verifyOtp(code),
    resetOtpState: jest.fn(),
  }),
}));

jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));

const speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
} as unknown as LiveSpeaker;

const show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  pledgeAmounts: null,
} as unknown as LiveShow;

function renderIsland() {
  return render(
    <PledgeStepIsland
      data={{
        hostname: "localhost",
        speaker,
        show,
        entryKind: "voted",
        stats: null,
        beneficiary: { status: "ready", beneficiary },
        state: parseFlowUrl(new URLSearchParams("podcast=dwarkesh&guest=demis-hassabis"), "pledge"),
        afterStep: "rally",
      }}
      viewer={voteFirstState.needsIdentity ? null : { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", hasVoted: true }}
    />,
  );
}

beforeEach(() => {
  commitState.status = "idle";
  commitState.canSubmit = true;
  commitState.commit.mockClear();
  voteFirstState.needsIdentity = false;
  voteFirstState.message = null;
  otpState.showOtpInput = false;
  otpState.error = null;
  otpState.verifyOtp = jest.fn();
  jest.mocked(noteFlowWrite).mockClear();
});

describe("the press after the commit hook has answered", () => {

  it("is on while the hook would take a pledge (control)", async () => {
    commitState.status = "idle";
    commitState.canSubmit = true;
    renderIsland();
    await waitFor(() => expect(screen.getByTestId("pledge-press")).toBeEnabled());
  });

  it("stays off once a pledge is confirming, so a second press cannot prepare a second pledge", async () => {
    commitState.status = "confirming";
    commitState.canSubmit = false;
    renderIsland();
    // The card is ready (the stub fires onReady), so nothing but canSubmit holds it.
    await screen.findByTestId("payment-element");
    await waitFor(() => expect(screen.getByTestId("pledge-press")).toBeDisabled());
  });
});

describe("an email code that did not check out", () => {
  it("is said once, in the code box, not again as a press refusal under it", async () => {
    voteFirstState.needsIdentity = true;
    otpState.showOtpInput = true;
    otpState.error = "That code did not match. Try again.";
    renderIsland();
    await screen.findAllByText("That code did not match. Try again.");
    expect(screen.getAllByText("That code did not match. Try again.")).toHaveLength(1);
    expect(screen.queryByTestId("pledge-vote-error")).toBeNull();
  });
});

/*
 * The exits' write mark (`flowExit.ts`): the email code checking out signs the fan in, a write for
 * the exits (the caller's page shows the fan signed out). A code that did not check out, or a
 * verify that answered nothing, marks nothing.
 */
describe("the email code's sign-in mark", () => {
  async function enterCode() {
    voteFirstState.needsIdentity = true;
    otpState.showOtpInput = true;
    renderIsland();
    fireEvent.paste(await screen.findByRole("textbox", { name: "Digit 1" }), { clipboardData: { getData: () => "123456" } });
    await waitFor(() => expect(otpState.verifyOtp).toHaveBeenCalledWith("123456"));
    // The island's handler continues after the verify's promise: let it run to its end.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("is set once when the code verifies", async () => {
    otpState.verifyOtp.mockResolvedValue({ isNewUser: false, userId: "u-1", profile: { id: "p-1" } });
    await enterCode();
    // Asserted right after the same flush the refusals use, so their "not called" is not vacuous.
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });

  it("is not set when the code is refused", async () => {
    otpState.verifyOtp.mockResolvedValue({ error: "Token has expired or is invalid" });
    await enterCode();
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });

  it("is not set when the verify answers nothing", async () => {
    otpState.verifyOtp.mockResolvedValue(undefined);
    await enterCode();
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });
});
