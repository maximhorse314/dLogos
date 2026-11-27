import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Podcast } from "@/interfaces/podcast";
import { V3ClaimBanner } from "../V3ClaimBanner";
import { CLAIM_COPY } from "@/components/podcasters-delphi/data";

// The banner's only job is to open the shared delphi claim modal with the
// right show and the right mount location; the modal itself has its own test.
const modalSpy = jest.fn();
jest.mock("@/components/podcasters-delphi/ClaimModal", () => ({
  ClaimModal: (props: { podcast: { name: string }; mountedOn: string }) => {
    modalSpy(props);
    return <div data-testid="claim-modal">{`${props.podcast.name}:${props.mountedOn}`}</div>;
  },
}));

const podcast = {
  id: "pod-1",
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast-9e1ec162",
  image_url: "https://example.com/art.jpg",
} as unknown as Podcast;

describe("V3ClaimBanner", () => {
  beforeEach(() => modalSpy.mockClear());

  it("asks the host the one question and offers the claim", () => {
    render(<V3ClaimBanner podcast={podcast} />);
    expect(screen.getByText("Is this your podcast?")).toBeInTheDocument();
    expect(screen.getByText(CLAIM_COPY.why)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Claim this page" })).toBeInTheDocument();
    expect(screen.queryByTestId("claim-modal")).toBeNull();
  });

  it("opens the shared claim modal for THIS show, mounted as the podcast page", () => {
    render(<V3ClaimBanner podcast={podcast} />);
    fireEvent.click(screen.getByRole("button", { name: "Claim this page" }));
    expect(screen.getByTestId("claim-modal")).toHaveTextContent("Dwarkesh Podcast:podcast_page");
    expect(modalSpy).toHaveBeenCalledWith(
      expect.objectContaining({ podcast, mountedOn: "podcast_page" }),
    );
  });

  it("dismisses", () => {
    render(<V3ClaimBanner podcast={podcast} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Is this your podcast?")).toBeNull();
  });

  it("carries no em dashes or exclamation marks (docs/german-copy.md)", () => {
    const { container } = render(<V3ClaimBanner podcast={podcast} />);
    expect(container.textContent).not.toMatch(/[—!]/);
  });
});
