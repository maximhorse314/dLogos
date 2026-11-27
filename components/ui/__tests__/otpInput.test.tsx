import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { OtpInput } from "../otp-input";

const boxes = () => screen.getAllByRole("textbox") as HTMLInputElement[];

describe("OtpInput", () => {
  it("completes when every box has a digit", () => {
    const onComplete = jest.fn();
    render(<OtpInput onComplete={onComplete} />);
    "123456".split("").forEach((d, i) => fireEvent.change(boxes()[i], { target: { value: d } }));
    expect(onComplete).toHaveBeenCalledWith("123456");
  });

  it("asks the phone for the emailed code, and a whole code in the first box fills every box", () => {
    const onComplete = jest.fn();
    render(<OtpInput onComplete={onComplete} />);
    expect(boxes()[0]).toHaveAttribute("autocomplete", "one-time-code");
    expect(boxes()[0]).toHaveAttribute("maxlength", "6");
    expect(boxes()[1]).toHaveAttribute("maxlength", "1");
    fireEvent.change(boxes()[0], { target: { value: "482913" } });
    expect(boxes().map((b) => b.value).join("")).toBe("482913");
    expect(onComplete).toHaveBeenCalledWith("482913");
  });

  it("a keystroke over a filled first box replaces its digit", () => {
    render(<OtpInput onComplete={jest.fn()} />);
    fireEvent.change(boxes()[0], { target: { value: "1" } });
    fireEvent.change(boxes()[0], { target: { value: "17" } });
    expect(boxes()[0].value).toBe("7");
    expect(boxes()[1].value).toBe("");
  });

  it("a paste into any box fills the code from the start", () => {
    const onComplete = jest.fn();
    render(<OtpInput onComplete={onComplete} />);
    fireEvent.paste(boxes()[3], { clipboardData: { getData: () => "Your code: 135 790" } });
    expect(boxes().map((b) => b.value).join("")).toBe("135790");
    expect(onComplete).toHaveBeenCalledWith("135790");
  });

  it("shows its hint line unless the page says it already", () => {
    const { rerender } = render(<OtpInput onComplete={jest.fn()} />);
    expect(screen.getByText(/Enter the 6-digit code/)).toBeInTheDocument();
    rerender(<OtpInput onComplete={jest.fn()} showHint={false} />);
    expect(screen.queryByText(/Enter the 6-digit code/)).not.toBeInTheDocument();
  });
});
