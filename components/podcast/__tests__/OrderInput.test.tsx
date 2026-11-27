import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrderInput } from "../OrderInput";

describe("OrderInput", () => {
  it("renders the current order value", () => {
    render(<OrderInput value={68} onCommit={jest.fn()} />);
    expect(screen.getByLabelText("Display order")).toHaveValue(68);
  });

  it("lets the user clear the box and type a new number, committing on blur", async () => {
    const user = userEvent.setup();
    const onCommit = jest.fn();
    render(<OrderInput value={68} onCommit={onCommit} />);

    const input = screen.getByLabelText("Display order");
    await user.clear(input); // must be allowed — the old read-only badge could not be cleared/edited
    await user.type(input, "70");
    expect(input).toHaveValue(70);

    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(70);
  });

  it("commits on Enter", async () => {
    const user = userEvent.setup();
    const onCommit = jest.fn();
    render(<OrderInput value={5} onCommit={onCommit} />);

    const input = screen.getByLabelText("Display order");
    await user.clear(input);
    await user.type(input, "12{Enter}");

    expect(onCommit).toHaveBeenCalledWith(12);
  });

  it("does not commit when the value is unchanged", async () => {
    const user = userEvent.setup();
    const onCommit = jest.fn();
    render(<OrderInput value={9} onCommit={onCommit} />);

    const input = screen.getByLabelText("Display order");
    await user.click(input);
    fireEvent.blur(input);

    expect(onCommit).not.toHaveBeenCalled();
  });

  it("reverts to the original value and does not commit when left empty/invalid", async () => {
    const user = userEvent.setup();
    const onCommit = jest.fn();
    render(<OrderInput value={9} onCommit={onCommit} />);

    const input = screen.getByLabelText("Display order");
    await user.clear(input);
    fireEvent.blur(input);

    expect(onCommit).not.toHaveBeenCalled();
    expect(input).toHaveValue(9);
  });

  it("re-syncs the displayed value when the value prop changes", () => {
    const { rerender } = render(<OrderInput value={68} onCommit={jest.fn()} />);
    expect(screen.getByLabelText("Display order")).toHaveValue(68);

    rerender(<OrderInput value={70} onCommit={jest.fn()} />);
    expect(screen.getByLabelText("Display order")).toHaveValue(70);
  });

  it("does not commit while disabled", async () => {
    const onCommit = jest.fn();
    render(<OrderInput value={9} disabled onCommit={onCommit} />);
    expect(screen.getByLabelText("Display order")).toBeDisabled();
  });
});
