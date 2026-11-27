import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { PostAsDlogosToggle } from "../PostAsDlogosToggle";

jest.mock("@/hooks/admin/useCurrentAdminProfile", () => ({
  useCurrentAdminProfile: () => ({
    profile: {
      id: "admin-id",
      firstName: "Ada",
      lastName: "Lovelace",
      xHandle: "@ada",
      imageUrl: "https://example.com/ada.png",
    },
    isLoading: false,
    error: null,
  }),
}));

describe("PostAsDlogosToggle", () => {
  it("renders checked by default with @dlogosxyz target", () => {
    const onChange = jest.fn();
    render(<PostAsDlogosToggle value={true} onChange={onChange} />);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getAllByText(/@dlogosxyz/i).length).toBeGreaterThan(0);
  });

  it("shows admin handle when value is false", () => {
    const onChange = jest.fn();
    render(<PostAsDlogosToggle value={false} onChange={onChange} />);
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(screen.getByText(/@ada/)).toBeInTheDocument();
  });

  it("calls onChange when toggled", () => {
    const onChange = jest.fn();
    render(<PostAsDlogosToggle value={true} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("respects currentAdmin override prop", () => {
    const onChange = jest.fn();
    render(
      <PostAsDlogosToggle
        value={false}
        onChange={onChange}
        currentAdmin={{
          id: "x",
          firstName: "Bob",
          lastName: null,
          xHandle: "@bob",
          imageUrl: null,
        }}
      />
    );
    expect(screen.getByText(/@bob/)).toBeInTheDocument();
  });
});
