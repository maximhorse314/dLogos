import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import {
  EditableSectionHeading,
  type EditableSectionHeadingHandle,
} from "../EditableSectionHeading";

describe("EditableSectionHeading", () => {
  it("renders the customTitle when provided", () => {
    render(<EditableSectionHeading defaultTitle="Default" customTitle="Custom" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Custom");
  });

  it("renders the default when customTitle is undefined or empty", () => {
    const { rerender } = render(<EditableSectionHeading defaultTitle="Default" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Default");

    rerender(<EditableSectionHeading defaultTitle="Default" customTitle="" />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Default");
  });

  it("enters edit mode when the imperative handle's enterEdit() is called", async () => {
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={jest.fn()}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByText("edit"));
    expect(screen.getByRole("textbox")).toHaveValue("Custom");
  });

  it("commits on Enter and calls onSave with the trimmed value", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "  Hello World  ");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSave).toHaveBeenCalledWith("Hello World");
    // After commit, exits edit mode
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("commits an empty value as null (reset)", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSave).toHaveBeenCalledWith(null);
  });

  it("cancels on Escape without calling onSave", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            customTitle="Custom"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Discarded");
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Custom");
  });

  it("commits on blur", async () => {
    const onSave = jest.fn();
    function Harness() {
      const ref = useRef<EditableSectionHeadingHandle>(null);
      return (
        <>
          <button onClick={() => ref.current?.enterEdit()}>edit</button>
          <EditableSectionHeading
            ref={ref}
            defaultTitle="Default"
            onSave={onSave}
          />
        </>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText("edit"));

    const input = screen.getByRole("textbox");
    await user.clear(input);
    await user.type(input, "Blurred Value");
    fireEvent.blur(input);

    expect(onSave).toHaveBeenCalledWith("Blurred Value");
  });
});
