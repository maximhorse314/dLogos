/**
 * The shell's accessibility set, and its mid-payment guard (S2).
 *
 * The dialog had `role`, `aria-modal`, an `aria-label` and backdrop-only close, and
 * NONE of Escape, a focus trap, initial focus, focus restoration or a scroll lock,
 * while `V3ResponsiveModal` and `UniversalShare` have all of them. Each item is
 * pinned here because each is invisible when it regresses: a missing focus trap
 * looks exactly like a working dialog until somebody presses Tab.
 *
 * The guard is the load-bearing one. A keystroke must not be able to abandon a
 * confirmed SetupIntent, so the FLOW reports interruptibility and the SHELL applies
 * it to every route out — Escape, the backdrop and the close button.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NominateModal } from "../NominateModal";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { isNominateFlowOpen } from "@/components/nominate/flowOpen";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";

/**
 * The flow is stubbed, and it exposes the ONE seam this suite needs: a control that
 * reports "not interruptible", which is what a live payment does.
 */
/*
 * `commit.ts` reaches `postNominationSignature` -> `utils/auth`, which constructs
 * the supabase client at module load, so importing the modal pulls that in. Stubbed
 * rather than worked around with env vars: `toUserIdentity` is the vote path's
 * leaderboard hand-off and nothing this suite exercises. This is also why the shell
 * had no test until now.
 */
jest.mock("@/prototypes/nominate/components/commit", () => ({
  toUserIdentity: () => null,
}));

/** Every mount of the flow, in order. Populated by the stub below. */
const flowMounts: number[] = [];

/*
 * The flow, stubbed — but with a REAL `@radix-ui/react-dialog` portalled inside it, which
 * is the whole point of this file's hardest test.
 *
 * `AuthenticationDialog` is a Radix dialog the flow opens at its commit. A
 * `document.createElement` stand-in cannot stand in for it: a hand-made node has no React
 * parent, so its keystrokes never bubble to the shell in the first place and the test
 * passes for broken and fixed code alike. Rendered here as a React CHILD of the flow, the
 * portal reproduces g135 exactly — DOM node under `document.body`, React parent inside the
 * surface.
 */
jest.mock("@/prototypes/nominate/components/NominateFlow", () => {
  const ReactLib = jest.requireActual<typeof import("react")>("react");
  const RadixDialog =
    jest.requireActual<typeof import("@radix-ui/react-dialog")>("@radix-ui/react-dialog");

  return {
    NominateFlow: (props: {
      onInterruptibleChange?: (next: boolean) => void;
      nestedDialogOpen?: boolean;
    }) => {
      const [authOpen, setAuthOpen] = ReactLib.useState(false);
      // Mount count, so a REMOUNT is observable — the key's whole job.
      ReactLib.useEffect(() => {
        flowMounts.push(Date.now());
      }, []);
      return (
        <div data-testid="flow">
          <button type="button" onClick={() => props.onInterruptibleChange?.(false)}>
            start payment
          </button>
          <button type="button" onClick={() => setAuthOpen(true)}>
            open sign in
          </button>
          <button type="button">last control</button>

          {/* The real primitive, with its own Escape handling. */}
          <RadixDialog.Root open={authOpen} onOpenChange={setAuthOpen}>
            <RadixDialog.Portal>
              <RadixDialog.Content data-testid="nested-auth-dialog">
                <RadixDialog.Title>Sign in</RadixDialog.Title>
                <input aria-label="email" />
              </RadixDialog.Content>
            </RadixDialog.Portal>
          </RadixDialog.Root>
        </div>
      );
    },
  };
});

const config = {
  intent: ENGAGE_INTENTS.PLEDGE,
  initialSpeaker: { id: "p-1", slug: "saylor", x_handle: "@saylor", first_name: "Michael" },
  initialPodcast: { id: "pod-1", slug: "jre", name: "JRE" },
} as unknown as EngageOpenConfig;

function open(onClose = jest.fn()) {
  const utils = render(<NominateModal open onClose={onClose} config={config} />);
  return { ...utils, onClose };
}

describe("NominateModal accessibility", () => {
  it("names the pledge entry for a screen reader", () => {
    open();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-label", "Back this nomination");
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
  });

  it("takes initial focus itself rather than putting it on Close", () => {
    open();
    // Focusing the first control would be Close, and opening a flow with Close
    // focused invites one keystroke to undo what the fan just asked for.
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("locks body scroll while open and restores what was there before", () => {
    document.body.style.overflow = "scroll";
    const { unmount } = open();
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("scroll");
  });

  it("returns focus to the control that opened it", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    const { unmount } = render(<NominateModal open onClose={jest.fn()} config={config} />);
    unmount();

    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("tells the chrome a flow is open, so signing in inside it cannot swap the page away", () => {
    expect(isNominateFlowOpen()).toBe(false);
    const { rerender, unmount } = open();
    expect(isNominateFlowOpen()).toBe(true);
    rerender(<NominateModal open={false} onClose={jest.fn()} config={config} />);
    expect(isNominateFlowOpen()).toBe(false);
    rerender(<NominateModal open onClose={jest.fn()} config={config} />);
    expect(isNominateFlowOpen()).toBe(true);
    unmount();
    expect(isNominateFlowOpen()).toBe(false);
  });

  it("closes on Escape", () => {
    const { onClose } = open();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("wraps Tab from the last control back to the first", () => {
    open();
    const controls = screen.getAllByRole("button");
    const last = controls[controls.length - 1];
    last.focus();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Tab" });
    expect(document.activeElement).toBe(controls[0]);
  });

  it("wraps Shift+Tab from the first control to the last", () => {
    open();
    const controls = screen.getAllByRole("button");
    controls[0].focus();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(controls[controls.length - 1]);
  });

  /* ── The guard ─────────────────────────────────────────────────── */

  it("ignores Escape while a payment is in flight", () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "start payment" }));

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveAttribute("data-interruptible", "false");
  });

  it("ignores a backdrop click while a payment is in flight", () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "start payment" }));

    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stands the close button down while a payment is in flight", () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "start payment" }));

    const close = screen.getByRole("button", { name: "Close" });
    expect(close).toBeDisabled();
    fireEvent.click(close);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("still closes on a backdrop click when nothing is in flight", () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/**
 * I5 and I6: the two ways this shell's key and focus handling reached OUTSIDE itself.
 */
describe("NominateModal does not reach past its own surface", () => {
  /*
   * THE g135 CASE, against the real primitive.
   *
   * REACT PORTAL EVENTS BUBBLE ALONG THE REACT TREE, NOT THE DOM TREE. The sign-in dialog
   * is a React descendant of the surface, so its keystrokes reach the surface's own
   * `onKeyDown` even though `createPortal` puts its DOM node under `document.body` —
   * which is why moving the listener off `document` onto the surface did NOT fix this.
   * One Escape closed the sign-in dialog AND the takeover, losing the comment the fan was
   * signing in to save, and it regressed the three pre-P5 entries too.
   *
   * The fix asks the DOM, which is the one thing that can tell the two apart.
   */
  it("closes ONLY the nested dialog when Escape is pressed inside it", async () => {
    const onClose = jest.fn();
    render(<NominateModal open onClose={onClose} config={config} />);

    fireEvent.click(screen.getByRole("button", { name: "open sign in" }));
    const field = await screen.findByLabelText("email");
    /*
     * Queried by its data attribute, not by role: an open Radix modal `aria-hidden`s
     * everything else, so the takeover is correctly out of the accessibility tree here.
     * What matters is the DOM fact — the portal's node is genuinely outside the surface,
     * which is exactly why React bubbling and DOM containment disagree.
     */
    const surface = document.querySelector("[data-nominate-modal]");
    expect(surface).not.toBeNull();
    expect(surface!.contains(field)).toBe(false);

    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });

    // Radix closed itself; the takeover stayed put.
    await waitFor(() =>
      expect(screen.queryByTestId("nested-auth-dialog")).not.toBeInTheDocument()
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  /* The other direction, so the guard cannot be satisfied by ignoring Escape entirely. */
  it("still closes the takeover on Escape from its own surface", () => {
    const { onClose } = open();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Back this nomination" }), {
      key: "Escape",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  /*
   * The opener must be captured ONCE. Several call sites pass an inline arrow for
   * `onClose`, so its identity changes every parent render; with it in the effect's
   * deps the effect re-ran, re-captured `document.activeElement` (by then a control
   * inside the dialog) as the opener, and called focus() on the surface again — taking
   * focus away from whatever the fan was typing into.
   */
  it("does not steal focus when the parent re-renders with a new onClose", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();

    function Parent({ tick }: { tick: number }) {
      return (
        <>
          <span data-testid="tick">{tick}</span>
          <NominateModal open onClose={() => undefined} config={config} />
        </>
      );
    }

    const { rerender, unmount } = render(<Parent tick={1} />);
    const inner = screen.getByRole("button", { name: "last control" });
    inner.focus();
    expect(document.activeElement).toBe(inner);

    // A new inline onClose identity on every one of these.
    rerender(<Parent tick={2} />);
    rerender(<Parent tick={3} />);
    expect(document.activeElement).toBe(inner);

    // And the opener is still the ORIGINAL control, not something inside the dialog.
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});

/**
 * The remount key, which is what makes `ENGAGE_INTENTS.PLEDGE` safe as a SHARED intent.
 *
 * Round 2 moved it from `scoped` to `shared` because a scoped intent with no `context`
 * makes `buildEngageKey` throw during render, and both real pledge call sites pass none.
 * The isolation scoping was meant to give comes from this key instead — so the argument for
 * that change rests on an assertion, not on a reading of the JSX.
 */
describe("the flow remounts per pairing", () => {
  const otherConfig = {
    intent: ENGAGE_INTENTS.PLEDGE,
    initialSpeaker: { id: "p-2", slug: "naval", x_handle: "@naval", first_name: "Naval" },
    initialPodcast: { id: "pod-2", slug: "tim-ferriss", name: "Tim Ferriss Show" },
  } as unknown as EngageOpenConfig;

  beforeEach(() => {
    flowMounts.length = 0;
  });

  it("remounts for a different pairing, so nothing carries over", () => {
    const { rerender } = render(<NominateModal open onClose={jest.fn()} config={config} />);
    expect(flowMounts).toHaveLength(1);

    rerender(<NominateModal open onClose={jest.fn()} config={otherConfig} />);
    expect(flowMounts).toHaveLength(2);
  });

  it("keeps the same instance for the same pairing, so progress survives a re-render", () => {
    const { rerender } = render(<NominateModal open onClose={jest.fn()} config={config} />);
    rerender(<NominateModal open onClose={jest.fn()} config={config} />);
    expect(flowMounts).toHaveLength(1);
  });
});
