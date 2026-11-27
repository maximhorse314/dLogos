import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { SHOW_TILE_ON_DARK, ShowArtwork } from "../avatars";
import { ImageFallbacks } from "@/app/_shared/islands/ImageFallbacks";

jest.mock("next/image", () => ({
  __esModule: true,
  default: ({ src, alt, unoptimized }: { src: string; alt: string; unoptimized?: boolean }) => (
    // eslint-disable-next-line @next/next/no-img-element -- a test stand-in for next/image
    <img src={src} alt={alt} data-testid="art" data-unoptimized={unoptimized ? "" : undefined} />
  ),
}));

const styleText = () => Array.from(document.querySelectorAll("style")).map((s) => s.textContent).join("");

describe("ShowArtwork", () => {
  it("draws the show's initials and no image when the artwork is missing", () => {
    render(<ShowArtwork name="Lex Fridman Podcast" src={null} width={46} frameClassName="h-14 w-14" />);
    expect(screen.queryByTestId("art")).toBeNull();
    expect(screen.getByText("LF")).toBeInTheDocument();
  });

  it("treats a placeholder or unrenderable URL as missing", () => {
    for (const src of ["/images/podcast_banner.png", "javascript:alert(1)", "http://insecure.example/a.jpg", "  "]) {
      const { unmount } = render(<ShowArtwork name="Acquired" src={src} width={30} />);
      expect(screen.queryByTestId("art")).toBeNull();
      expect(screen.getByText("A")).toBeInTheDocument();
      unmount();
    }
  });

  it("keeps the initials under the artwork, so a failed load shows the tile", () => {
    render(
      <>
        <ImageFallbacks />
        <ShowArtwork name="Acquired" src="https://cdn.example/acquired.jpg" width={46} />
      </>,
    );
    const img = screen.getByTestId("art");
    expect(img).toHaveAttribute("src", "https://cdn.example/acquired.jpg");
    expect(screen.getByText("A")).toBeInTheDocument();
    fireEvent.error(img);
    expect(styleText()).toBe("img[src=\"https://cdn.example/acquired.jpg\"]{visibility:hidden!important}");
    expect(screen.getByText("A")).toBeInTheDocument();
  });

  it("is named by alt, and hidden when the text beside it names the show", () => {
    const { rerender } = render(<ShowArtwork name="Acquired" src={null} width={80} alt="Acquired" />);
    expect(screen.getByRole("img", { name: "Acquired" })).toBeInTheDocument();
    rerender(<ShowArtwork name="Acquired" src={null} width={80} />);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("shows one larger initial on a badge under 24 px, and both from 24 px", () => {
    const { rerender } = render(<ShowArtwork name="Lex Fridman Podcast" src={null} width={16} />);
    expect(screen.getByText("L")).toHaveClass("text-[length:60cqi]");
    rerender(<ShowArtwork name="Lex Fridman Podcast" src={null} width={22} />);
    expect(screen.getByText("L")).toBeInTheDocument();
    rerender(<ShowArtwork name="Lex Fridman Podcast" src={null} width={24} />);
    expect(screen.getByText("LF")).toHaveClass("text-[length:34cqi]");
  });

  it("wears its dark palette on a surface dark in both themes", () => {
    render(<ShowArtwork name="Acquired" src={null} width={22} initialsClassName={SHOW_TILE_ON_DARK} />);
    const tile = screen.getByText("A");
    expect(tile).toHaveClass("from-[#2a2150]", "to-[#1a1333]", "text-[#b4a6ff]");
    expect(tile).not.toHaveClass("from-[#ede9fe]", "to-[#ddd6fe]", "text-dld-violetMid");
  });

  it("draws an already-final URL as it is when unoptimized", () => {
    const src = "/_next/image?url=https%3A%2F%2Fcdn.example%2Fa.jpg&w=256&q=75";
    render(<ShowArtwork name="Acquired" src={src} width={50} unoptimized />);
    expect(screen.getByTestId("art")).toHaveAttribute("src", src);
    expect(screen.getByTestId("art")).toHaveAttribute("data-unoptimized");
  });
});
