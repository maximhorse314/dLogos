import React, { useRef, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useFocusTrap } from "../useFocusTrap";

function Layer() {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  return (
    <div ref={ref} tabIndex={-1} data-testid="layer">
      <button type="button">First</button>
      <button type="button" disabled>
        Off
      </button>
      <button type="button">Last</button>
    </div>
  );
}

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Close
      </button>
      {open && <Layer />}
    </>
  );
}

describe("useFocusTrap", () => {
  it("moves focus in on open, keeps Tab inside, and gives focus back on close", () => {
    render(<Page />);
    const opener = screen.getByText("Open");
    opener.focus();
    act(() => opener.click());
    expect(document.activeElement).toBe(screen.getByTestId("layer"));

    const first = screen.getByText("First");
    const last = screen.getByText("Last");
    // From the container, Tab goes to the first control; Shift+Tab to the last.
    fireEvent.keyDown(document.activeElement as Element, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    act(() => screen.getByText("Close").click());
    expect(screen.queryByTestId("layer")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
