/**
 * The site's one fallback path for a dead picture: a failed <img> is hidden by a `<style>` keyed by
 * its `src`, and its markup is never touched (no hydration mismatch).
 */
import React from "react";
import { render, fireEvent } from "@testing-library/react";
import { ImageFallbacks } from "../ImageFallbacks";

const styleText = () => Array.from(document.querySelectorAll("style")).map((s) => s.textContent).join("");

/** A server-rendered picture, outside React's tree (as one streamed in before hydration is). */
function picture(src: string, failed = false) {
  const img = document.createElement("img");
  img.setAttribute("alt", "");
  img.setAttribute("src", src);
  if (failed) {
    Object.defineProperty(img, "complete", { value: true });
    Object.defineProperty(img, "naturalWidth", { value: 0 });
    Object.defineProperty(img, "currentSrc", { value: src });
  }
  document.body.appendChild(img);
  return img;
}

afterEach(() => document.querySelectorAll("img").forEach((img) => img.remove()));

describe("ImageFallbacks", () => {
  it("hides an image that fails after it mounted, without touching the image", () => {
    render(<ImageFallbacks />);
    const img = picture("/_next/image?url=https%3A%2F%2Fpbs.twimg.com%2Fa.jpg&w=96&q=75");
    expect(styleText()).toBe("");
    fireEvent.error(img);
    expect(styleText()).toBe(`img[src="${img.getAttribute("src")}"]{visibility:hidden!important}`);
    expect(img.getAttributeNames().sort()).toEqual(["alt", "src"]);
  });

  it("catches an image that had already failed before it mounted", () => {
    picture("https://example.com/gone.png", true);
    render(<ImageFallbacks />);
    expect(styleText()).toContain("img[src=\"https://example.com/gone.png\"]");
  });

  it("escapes quotes and backslashes in the selector, and lists a src once", () => {
    render(<ImageFallbacks />);
    const img = picture("https://example.com/a\"b\\c.png");
    fireEvent.error(img);
    fireEvent.error(img);
    expect(styleText()).toBe("img[src=\"https://example.com/a\\\"b\\\\c.png\"]{visibility:hidden!important}");
  });
});
