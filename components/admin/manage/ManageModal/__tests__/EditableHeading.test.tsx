import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { EditableHeading } from "../EditableHeading";

it("commits trimmed value on blur; empty becomes null", () => {
  const onChange = jest.fn();
  render(<EditableHeading placeholder="Default" onChange={onChange} />);
  const input = screen.getByPlaceholderText("Default");
  fireEvent.change(input, { target: { value: "  Custom  " } });
  fireEvent.blur(input);
  expect(onChange).toHaveBeenCalledWith("Custom");
  fireEvent.change(input, { target: { value: "   " } });
  fireEvent.blur(input);
  expect(onChange).toHaveBeenLastCalledWith(null);
});
