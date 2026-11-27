import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShuffleControls, SocketLock } from "../islands/ShuffleControls";
import { Socket } from "../islands/PickerStage";

// PickerStage imports its Server Actions (and through them the server read layer): not under test here.
jest.mock("../../_lib/pickerActions", () => ({ loadPickerMarks: jest.fn(), loadPickerPair: jest.fn(), loadPickerRail: jest.fn() }));

function setupLock(over: Partial<React.ComponentProps<typeof SocketLock>> = {}) {
  const props: React.ComponentProps<typeof SocketLock> = {
    side: "speaker",
    name: null,
    on: false,
    running: false,
    onToggle: jest.fn(),
    ...over,
  };
  const view = render(<SocketLock {...props} />);
  const lock = view.container.querySelector(`[data-lock="${props.side}"]`) as HTMLButtonElement;
  return { props, lock };
}

describe("ShuffleControls", () => {
  // Ankit, 2026-09-29: the Locks moved under the names, so the row is Shuffle alone.
  it("is Shuffle alone, with no Lock beside it", () => {
    const { container } = render(<ShuffleControls onShuffle={jest.fn()} canShuffle running={false} />);
    expect(screen.getByRole("button", { name: "Shuffle" })).toBeEnabled();
    expect(container.querySelector("[data-lock]")).toBeNull();
  });

  it("disables Shuffle when there is nothing to deal", () => {
    render(<ShuffleControls onShuffle={jest.fn()} canShuffle={false} running={false} />);
    expect(screen.getByRole("button", { name: "Shuffle" })).toBeDisabled();
  });

  it("marks Shuffle busy while it spins", () => {
    render(<ShuffleControls onShuffle={jest.fn()} canShuffle running />);
    expect(screen.getByRole("button", { name: "Shuffle" })).toHaveAttribute("aria-busy", "true");
  });
});

describe("SocketLock", () => {
  it("hides while its socket is empty, keeping its space", () => {
    const { lock } = setupLock();
    expect(lock).toBeInTheDocument();
    expect(lock).toHaveAttribute("aria-hidden", "true");
    expect(lock).toHaveAttribute("tabindex", "-1");
    expect(lock.className).not.toContain("lockShown");
  });

  it("shows as a quiet icon once its socket holds someone, named for them", () => {
    const { lock } = setupLock({ name: "Andrew Wilson" });
    expect(lock.className).toContain("lockShown");
    expect(lock).toHaveAccessibleName("Keep Andrew Wilson for the next shuffle");
    // Icon only: no "Lock" / "Locked" word beside the glyph.
    expect(lock).toHaveTextContent("");
  });

  it("offers to unlock once on, and toggles its own side", () => {
    const { lock, props } = setupLock({ side: "show", name: "Lex Fridman Podcast", on: true });
    expect(lock).toHaveAttribute("aria-pressed", "true");
    expect(lock).toHaveAccessibleName("Unlock Lex Fridman Podcast");
    fireEvent.click(lock);
    expect(props.onToggle).toHaveBeenCalledWith("show");
  });

  it("holds still while a shuffle is spinning", () => {
    const { lock } = setupLock({ name: "A", running: true });
    expect(lock).toBeDisabled();
  });
});

describe("Socket", () => {
  it("puts its Lock right under the name, outside the pick button", () => {
    const { container } = render(
      <Socket
        kind="speaker"
        label="Pick a speaker"
        filled={{ key: "andrew-wilson", src: "", name: "Andrew Wilson", initials: "AW" }}
        spin={null}
        active={false}
        landing={false}
        onSelect={jest.fn()}
        onClear={jest.fn()}
        shapeRef={createRef<HTMLSpanElement>()}
        dropReady={false}
        dropOver={false}
        onDragOver={jest.fn()}
        onDragLeave={jest.fn()}
        onDrop={jest.fn()}
        lock={<SocketLock side="speaker" name="Andrew Wilson" on={false} running={false} onToggle={jest.fn()} />}
      />,
    );
    const pick = screen.getByRole("button", { name: /Pick a speaker: Andrew Wilson/ });
    const name = screen.getByText("Andrew Wilson");
    const lock = container.querySelector("[data-lock='speaker']") as HTMLElement;
    expect(pick.contains(lock)).toBe(false);
    expect(name.compareDocumentPosition(lock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
