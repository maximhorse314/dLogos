/**
 * The pledge step's form in its frame (`PledgeForm`): one card, pending until the step's data is
 * published (`PublishStepData`), then live without remounting; the viewer part's signals
 * (`PublishPledgeViewer`) decide whether the pay column waits on the layout hint, names the fan,
 * or asks who they are. The form must not remount when the viewer arrives: a fan who typed keeps
 * what they typed.
 *
 * The hooks are stubbed at their own module boundary (as in `PledgeStepIsland.press.test.tsx`);
 * the form, the island and the step are real.
 */
import React, { useEffect } from "react";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { PLEDGE_TAKEOVER_COPY as COPY } from "@/lib/nominate/pledgeLogic";
import { parseFlowUrl } from "../../_lib/state";
import type { BackingViewer } from "../../_lib/backingViewer";
import { PledgeForm, PublishPledgeViewer, type PledgeViewerSignal } from "../islands/PledgeForm";
import type { PledgeData } from "../islands/PledgeStepIsland";
import { PublishStepData, StepDataProvider } from "../islands/StepData";

jest.mock("@stripe/stripe-js/pure", () => ({ loadStripe: jest.fn(() => Promise.resolve(null)) }));

jest.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => null,
  useElements: () => null,
}));

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), prefetch: jest.fn() }) }));
jest.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));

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

/* How many times the live form's body mounted: a remount would reset the fan's typed fields. */
let mockBodyMounts = 0;

jest.mock("../hooks/usePledgeCommit", () => ({
  usePledgeCommit: () => {
    useEffect(() => {
      mockBodyMounts += 1;
    }, []);
    return {
      status: "idle",
      canSubmit: true,
      submitting: false,
      message: null,
      error: null,
      beneficiaryState: { status: "ready", beneficiary },
      beneficiary,
      pickBeneficiary: jest.fn(),
      commit: jest.fn(),
    };
  },
}));

jest.mock("../hooks/useBackingVote", () => ({
  useBackingVote: ({ viewer }: { viewer: { hasVoted: boolean } | null }) => ({
    status: "idle",
    message: null,
    working: false,
    needsIdentity: !viewer,
    hasExistingVote: viewer?.hasVoted ?? false,
    ensure: jest.fn(),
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

const DATA: PledgeData = {
  speaker,
  show,
  entryKind: "voted",
  stats: null,
  beneficiary: { status: "ready", beneficiary },
  hostname: "localhost",
  state: parseFlowUrl(new URLSearchParams("podcast=dwarkesh&guest=demis-hassabis"), "pledge"),
  afterStep: "rally",
};

const ADA: BackingViewer = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", hasVoted: true };

const HINT_IN_PULSE = "hidden [html[data-auth=in]_&]:block";
const HINT_OUT = "[html[data-auth=in]_&]:hidden";

function Harness({ data, signals }: { data: PledgeData | null; signals: PledgeViewerSignal[] }) {
  return (
    <StepDataProvider>
      {data ? <PublishStepData data={data} /> : null}
      <PledgeForm
        chip={<div data-testid="chip-slot" />}
        recent={<div data-testid="recent-slot" />}
        viewer={
          <>
            {signals.map((signal) => (
              <PublishPledgeViewer key={typeof signal === "object" ? "fan" : signal} signal={signal} />
            ))}
          </>
        }
      />
    </StepDataProvider>
  );
}

/** The pay column's signed-in wrapper that pulses while the viewer part has not answered. */
function hintInPulse(): HTMLElement | null {
  const column = screen.getByTestId("pledge-pay-column");
  return Array.from(column.querySelectorAll<HTMLElement>("div")).find((div) => div.className === HINT_IN_PULSE) ?? null;
}

beforeEach(() => {
  mockBodyMounts = 0;
});

describe("before the step's data", () => {
  it("renders the pending card: tiles disabled and busy, the custom input disabled, no press", () => {
    render(<Harness data={null} signals={[]} />);
    expect(screen.getByLabelText("Loading this step")).toHaveAttribute("aria-busy", "true");
    const tiles = within(screen.getByRole("radiogroup", { name: "Pledge amount" })).getAllByRole("radio", { hidden: true });
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile).toBeDisabled();
      expect(tile).toHaveAttribute("aria-busy", "true");
    }
    expect(screen.getByLabelText(COPY.amountCustomFieldLabel)).toBeDisabled();
    expect(screen.queryByTestId("pledge-press")).toBeNull();
    expect(screen.getByTestId("chip-slot")).toBeInTheDocument();
    expect(screen.getByTestId("recent-slot")).toBeInTheDocument();
  });

  it("renders the live form once PledgeData is published, in the same tree (no remount)", () => {
    // Signed in, so the live pay column has its press (signed out, Send code comes first).
    const { rerender } = render(<Harness data={null} signals={[ADA]} />);
    expect(screen.queryByTestId("pledge-press")).toBeNull();
    const column = screen.getByTestId("pledge-pay-column");
    expect(mockBodyMounts).toBe(1);
    rerender(<Harness data={DATA} signals={[ADA]} />);
    expect(mockBodyMounts).toBe(1);
    expect(screen.getByTestId("pledge-pay-column")).toBe(column);
    expect(screen.queryByLabelText("Loading this step")).toBeNull();
    expect(screen.getByTestId("pledge-press")).toBeInTheDocument();
    expect(screen.getByTestId("pledge-pay-column")).toBeInTheDocument();
    expect(screen.getByTestId("pledge-public-toggle")).toBeEnabled();
    expect(screen.getByTestId("chip-slot")).toBeInTheDocument();
    expect(screen.getByTestId("recent-slot")).toBeInTheDocument();
  });
});

describe("the viewer part's signals", () => {
  it("keeps the pay column waiting on the hint while the swap says out and waiting", () => {
    render(<Harness data={DATA} signals={["out", "waiting"]} />);
    const pulse = hintInPulse();
    expect(pulse).not.toBeNull();
    // The signed-in geometry, pulsing: the press there is the frame's, disabled and busy.
    const pulsePress = within(pulse!).getByRole("button", { hidden: true });
    expect(pulsePress).toBeDisabled();
    expect(pulsePress).toHaveAttribute("aria-busy", "true");
    // The signed-out geometry sits behind the hint, the identity block in it.
    expect(screen.getByTestId("pledge-identity").closest(`div[class="${HINT_OUT}"]`)).not.toBeNull();
    expect(screen.queryByTestId("pledge-identity-known")).toBeNull();
  });

  it("lets a BackingViewer win over waiting: the fan is named, no pulse, no fields", () => {
    render(<Harness data={DATA} signals={[ADA, "waiting"]} />);
    expect(hintInPulse()).toBeNull();
    expect(screen.getByTestId("pledge-identity-known")).toHaveTextContent("Ada Lovelace");
    expect(screen.getByTestId("pledge-identity-known")).toHaveTextContent("ada@example.com");
    expect(screen.queryByTestId("pledge-identity")).toBeNull();
  });

  it("shows the signed-out identity block for out alone, not behind the hint", () => {
    render(<Harness data={DATA} signals={["out"]} />);
    expect(hintInPulse()).toBeNull();
    const block = screen.getByTestId("pledge-identity");
    expect(block.closest(`div[class="${HINT_OUT}"]`)).toBeNull();
    expect(screen.getByTestId("pledge-identity-firstName")).toBeEnabled();
    expect(screen.queryByTestId("pledge-identity-known")).toBeNull();
  });
});

describe("a BackingViewer arriving", () => {
  it("does not remount the form: the typed identity and the chosen amount survive", () => {
    const { rerender } = render(<Harness data={DATA} signals={["out", "waiting"]} />);
    expect(mockBodyMounts).toBe(1);

    fireEvent.change(screen.getByTestId("pledge-identity-firstName"), { target: { value: "Grace" } });
    fireEvent.change(screen.getByTestId("pledge-identity-email"), { target: { value: "grace@example.com" } });
    const tiles = within(screen.getByRole("radiogroup", { name: "Pledge amount" })).getAllByRole("radio");
    const picked = tiles[tiles.length - 2];
    fireEvent.click(picked);
    expect(picked).toHaveAttribute("aria-checked", "true");

    // The viewer part answers with the fan.
    act(() => rerender(<Harness data={DATA} signals={[ADA]} />));
    expect(screen.getByTestId("pledge-identity-known")).toHaveTextContent("Ada Lovelace");
    expect(within(screen.getByRole("radiogroup", { name: "Pledge amount" })).getAllByRole("radio")[tiles.length - 2]).toHaveAttribute("aria-checked", "true");
    expect(mockBodyMounts).toBe(1);

    // And if the fan is gone again (signed out), the fields come back as they were typed.
    act(() => rerender(<Harness data={DATA} signals={["out"]} />));
    expect(screen.getByTestId("pledge-identity-firstName")).toHaveValue("Grace");
    expect(screen.getByTestId("pledge-identity-email")).toHaveValue("grace@example.com");
    expect(mockBodyMounts).toBe(1);
  });
});

describe("the step's shell carries no Stripe code", () => {
  // The root layout prefetches the bare /nominate/pledge shell, and the router loads the shell's
  // client JS with it: Stripe must stay in the lazy chunks that load on use (`pledgeLazy.tsx`
  // `PledgeCardForm`, Boost's `BoostPay`), never in a module the form imports statically.
  it("imports Stripe only from the card form and Boost's pay card", () => {
    const islands = join(__dirname, "../islands");
    const importers = readdirSync(islands)
      .filter((name) => /\.tsx?$/.test(name))
      .filter((name) => /from "(@stripe\/|@\/lib\/pledging\/stripeJs")/.test(readFileSync(join(islands, name), "utf8")));
    expect(importers.sort()).toEqual(["BoostPay.tsx", "PledgeCardFields.tsx"]);
  });
});
