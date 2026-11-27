import { render } from "@testing-library/react";
import { ShowPlate } from "../ShowPlate";

describe("ShowPlate", () => {
  it("draws the initials under the artwork, so a failed image never shows a broken icon", () => {
    const { container } = render(<ShowPlate show={{ name: "Acquired Podcast", artworkUrl: "https://example.com/a.jpg" }} />);
    expect(container.textContent).toContain("AP");
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toContain("example.com");
    expect(img?.getAttribute("src")).not.toContain("image-proxy");
  });

  it("takes its size as a string custom property", () => {
    const { container } = render(<ShowPlate show={{ name: "Acquired", artworkUrl: "https://example.com/a.jpg" }} size={44} />);
    expect((container.firstChild as HTMLElement).style.getPropertyValue("--plate-size")).toBe("44px");
  });
});
