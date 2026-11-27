import React from "react";
import { render } from "@testing-library/react";
import { NavPlacement, navVariantFor } from "../NavPlacement";

let mockPath = "/";
jest.mock("next/navigation", () => ({ usePathname: () => mockPath }));

const wrapper = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe("NavPlacement", () => {
  it("places the bar from the path inside the shell", () => {
    expect(navVariantFor("/explore")).toBe("fixed");
    expect(navVariantFor("/nominations")).toBe("fixed");
    expect(navVariantFor("/podcasts/some-show")).toBe("inline");
  });

  it("never reads the overlay from the path: the landing's resolved bar is the fallback's", () => {
    // The landing asks for the overlay in its own markup (data-nav-overlay, siteNav.module.css),
    // so the Suspense fallback (inline) and the resolved bar are the same markup there.
    expect(navVariantFor("/")).toBe("inline");
    mockPath = "/";
    const { container } = render(<NavPlacement>bar</NavPlacement>);
    const el = wrapper(container);
    expect(el.className.split(" ")).toEqual(["bridge", "inFlow"]);
    expect(el.getAttribute("data-nav")).toBe("inline");
    expect(el.querySelector(".spacer")).toBeNull();
  });

  it("is the light bar by default, with a spacer on fixed paths", () => {
    mockPath = "/explore";
    const { container } = render(<NavPlacement>bar</NavPlacement>);
    const el = wrapper(container);
    expect(el.className).toBe("bridge");
    expect(el.getAttribute("data-nav")).toBe("fixed");
    expect(el.querySelector(".spacer")).not.toBeNull();
  });

  it("lets a page outside the shell ask for the dark bar over its hero", () => {
    // /for-guests is on no path rule (it would be inline); the page says where it sits.
    mockPath = "/for-guests";
    const { container } = render(
      <NavPlacement tone="dark" variant="overlay">
        bar
      </NavPlacement>,
    );
    const el = wrapper(container);
    expect(el.className.split(" ")).toEqual(["bridge", "bridgeDark"]);
    // Overlay: fixed over the page (so --nav-h reaches the content), no spacer.
    expect(el.getAttribute("data-nav")).toBe("fixed");
    expect(el.querySelector(".spacer")).toBeNull();
  });
});
