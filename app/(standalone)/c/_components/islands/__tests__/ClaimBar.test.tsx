import React from "react";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";

const claim = jest.fn();
const replace = jest.fn();
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh }) }));
jest.mock("@/hooks/useShare", () => ({ useShare: () => ({ share: jest.fn(), copied: false }) }));
jest.mock("../../../_lib/actions", () => ({ claimCatalystAction: (...args: unknown[]) => claim(...args) }));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/lib/catalysts/claimClient", () => ({
  readXSession: jest.fn(),
  startXClaim: jest.fn(async () => {}),
  startXLink: jest.fn(async () => {}),
  CatalystClaimError: class CatalystClaimError extends Error {},
}));
jest.mock("@/utils/userStorage", () => ({ getUserInfo: jest.fn() }));
jest.mock("@/app/(app)/_components/shell/islands/signOut", () => ({ signOutViewer: jest.fn(async () => {}) }));
import { readXSession, startXClaim, startXLink } from "@/lib/catalysts/claimClient";
import { getUserInfo } from "@/utils/userStorage";
import { signOutViewer } from "@/app/(app)/_components/shell/islands/signOut";
import { captureEvent } from "@/utils/analytics";
import { ClaimBar, type ClaimBarProps } from "../ClaimBar";

const props = (over: Partial<ClaimBarProps> = {}): ClaimBarProps => ({
  mode: "invite",
  handle: "@noraquinn",
  firstName: "Nora",
  canClaimWithX: true,
  handleHasAccount: true,
  countsToward: true,
  pagePath: "/c/noraquinn",
  cardImageUrl: "https://storage.test/share/nomination/lex/sam-altman-1/ck-nora-quinn-1.jpg",
  voteHref: "/nominate?ref=noraq7k2",
  shareUrl: "https://dlogos.xyz/c/noraquinn?ref=noraq7k2",
  shareText: "I asked for Sam Altman on Lex Fridman Podcast.",
  catalystId: "cat-1",
  ...over,
});

const session = (handle: string | null) => ({ accessToken: "token", handle });

beforeEach(() => {
  jest.clearAllMocks();
  claim.mockResolvedValue({ success: true, data: { handle: "@noraquinn", pagePath: "/c/noraquinn", newlyClaimed: 1, votesCounted: 0 }, message: "" });
  sessionStorage.clear();
  (getUserInfo as jest.Mock).mockReturnValue(null);
});

const TRIP = "dlogos:catalyst-claim-trip:@noraquinn";
const signedInWithEmail = (over: Record<string, unknown> = {}) =>
  (getUserInfo as jest.Mock).mockReturnValue({ id: "me-1", email: "sam@example.com", created_at: 0, ...over });
/** Clicks and lets the async handler settle inside act. */
const tap = async (button: HTMLElement) => {
  await act(async () => {
    fireEvent.click(button);
  });
};
const tapChampion = async () => tap(await screen.findByRole("button", { name: /Champion this conversation/ }));

describe("ClaimBar", () => {
  it("previews the moment after championing for an admin: the success message, no claim, no page view", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@noraquinn"));
    render(<ClaimBar {...props({ mode: "owner", canClaimWithX: false, preview: true })} />);
    expect(screen.getByRole("status")).toHaveTextContent("You're championing it, and it counts as your vote.");
    expect(screen.getByRole("button", { name: /Share on X/ })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(claim).not.toHaveBeenCalled();
    expect(captureEvent).not.toHaveBeenCalled();
  });

  it("champions it by itself when the page is back from X's sign-in as this person", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@noraquinn"));
    render(<ClaimBar {...props()} />);
    await waitFor(() => expect(claim).toHaveBeenCalledTimes(1));
    expect(claim.mock.calls[0]).toEqual(["token", "@noraquinn"]);
  });

  it("says it counts as their vote when the claim cast it, then reloads the page with it counted", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@noraquinn"));
    claim.mockResolvedValue({
      success: true,
      data: { handle: "@noraquinn", pagePath: "/c/noraquinn", newlyClaimed: 1, votesCounted: 1 },
      message: "You're championing it, and it counts as your vote.",
    });
    render(<ClaimBar {...props()} />);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(replace).toHaveBeenCalledWith("/c/noraquinn", { scroll: false });
    expect(screen.getByRole("status")).toHaveTextContent("You're championing it, and it counts as your vote.");
  });

  it("keeps the claim when no vote was counted", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@noraquinn"));
    render(<ClaimBar {...props()} />);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.getByRole("status")).toHaveTextContent("You're championing it. Your name is on the nomination now.");
  });

  it("shows the claim's own refusal and offers it again", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@noraquinn"));
    claim.mockResolvedValue({ success: false, error: "no_open_invite", message: "There's no open invite for @noraquinn." });
    render(<ClaimBar {...props()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("There's no open invite for @noraquinn.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("never sends the champion call while X is signed in as someone else: it asks first", async () => {
    // The claim would champion THAT account's invites, from this person's page.
    (readXSession as jest.Mock).mockResolvedValue(session("@someoneelse"));
    render(<ClaimBar {...props()} />);
    await tapChampion();
    const dialog = await screen.findByRole("dialog", { name: "This page is for @noraquinn" });
    expect(dialog).toHaveTextContent(
      "You're signed in as @someoneelse. To champion it, sign in with X as @noraquinn. We'll sign you out of @someoneelse first.",
    );
    expect(captureEvent).toHaveBeenCalledWith("catalyst_v1:claim_rejected", { handle: "@noraquinn", reason: "other_x_account" });
    expect(claim).not.toHaveBeenCalled();
    expect(startXClaim).not.toHaveBeenCalled();
  });

  it("asks a person signed in with email or Google too, when the handle is someone's account", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session(null));
    signedInWithEmail();
    render(<ClaimBar {...props()} />);
    await tapChampion();
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("You're signed in as sam@example.com.");
    expect(screen.queryByRole("button", { name: /Link @noraquinn/ })).toBeNull();
    expect(captureEvent).toHaveBeenCalledWith("catalyst_v1:claim_rejected", { handle: "@noraquinn", reason: "signed_in_other" });
  });

  it("signs out in place, without leaving the page, then sends them to sign in with X", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@someoneelse"));
    const order: string[] = [];
    (signOutViewer as jest.Mock).mockImplementation(async () => void order.push("sign_out"));
    (startXClaim as jest.Mock).mockImplementation(async () => void order.push("x"));
    render(<ClaimBar {...props()} />);
    await tapChampion();
    await tap(await screen.findByRole("button", { name: /^Sign in as @noraquinn$/ }));
    await waitFor(() => expect(startXClaim).toHaveBeenCalledWith("/c/noraquinn?claim"));
    expect(order).toEqual(["sign_out", "x"]);
    expect(replace).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(TRIP)).toBe("1");
  });

  it("offers to link the handle while nobody has signed in as it, and links it without signing out", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session(null));
    signedInWithEmail();
    render(<ClaimBar {...props({ handleHasAccount: false })} />);
    await tapChampion();
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "You're signed in as sam@example.com. Link @noraquinn to your account and champion it with X. Nothing posts without you.",
    );
    expect(screen.getByRole("button", { name: "Sign in as @noraquinn instead" })).toBeInTheDocument();
    await tap(screen.getByRole("button", { name: /Link @noraquinn and champion it/ }));
    await waitFor(() => expect(startXLink).toHaveBeenCalledWith("/c/noraquinn?claim"));
    expect(signOutViewer).not.toHaveBeenCalled();
    expect(startXClaim).not.toHaveBeenCalled();
  });

  it("says linking replaces the X account theirs holds now", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@oldme"));
    signedInWithEmail({ x_handle: "@oldme" });
    render(<ClaimBar {...props({ handleHasAccount: false })} />);
    await tapChampion();
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Your account is linked to @oldme now. Linking @noraquinn replaces it.",
    );
  });

  it("only offers signing in to an account with no email (linking would fold it into the catalyst's)", async () => {
    (readXSession as jest.Mock).mockResolvedValue(session("@someoneelse"));
    signedInWithEmail({ email: undefined, x_handle: "@someoneelse" });
    render(<ClaimBar {...props({ handleHasAccount: false })} />);
    await tapChampion();
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: /Link @noraquinn/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Sign in as @noraquinn$/ })).toBeInTheDocument();
  });

  it("asks again when they come back from X as someone else", async () => {
    sessionStorage.setItem(TRIP, "1");
    (readXSession as jest.Mock).mockResolvedValue(session("@someoneelse"));
    render(<ClaimBar {...props()} />);
    expect(await screen.findByRole("dialog")).toHaveTextContent("You're signed in with X as @someoneelse.");
    expect(sessionStorage.getItem(TRIP)).toBeNull();
    expect(claim).not.toHaveBeenCalled();
  });

  it("asks nothing of a visitor who arrives signed in as someone else until they tap", async () => {
    // An admin opening an invite link, say.
    (readXSession as jest.Mock).mockResolvedValue(session("@someoneelse"));
    render(<ClaimBar {...props()} />);
    await screen.findByRole("button", { name: /Champion this conversation/ });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends a person with no X session to sign in with X, back to the invite link", async () => {
    (readXSession as jest.Mock).mockResolvedValue(null);
    render(<ClaimBar {...props()} />);
    await tapChampion();
    await waitFor(() => expect(startXClaim).toHaveBeenCalledWith("/c/noraquinn?claim"));
    expect(claim).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers their own page's actions once they champion it", () => {
    (readXSession as jest.Mock).mockResolvedValue(null);
    render(<ClaimBar {...props({ mode: "owner" })} />);
    expect(screen.getByRole("button", { name: /Share on X/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Save your card" })).toHaveAttribute("href", props().cardImageUrl);
  });

  it("credits a visitor's vote to them only when their link carries a rally code", () => {
    (readXSession as jest.Mock).mockResolvedValue(null);
    const { rerender } = render(<ClaimBar {...props({ mode: "claimed" })} />);
    expect(screen.getByRole("link", { name: "Vote with Nora" })).toBeInTheDocument();
    expect(screen.getByText("Your vote counts toward Nora.")).toBeInTheDocument();
    rerender(<ClaimBar {...props({ mode: "claimed", countsToward: false })} />);
    expect(screen.getByRole("link", { name: "Vote for it" })).toBeInTheDocument();
    expect(screen.queryByText(/counts toward/)).toBeNull();
  });
});
