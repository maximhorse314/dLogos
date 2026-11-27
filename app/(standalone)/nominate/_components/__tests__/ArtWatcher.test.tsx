/**
 * ArtWatcher marks an image's verdict as one attribute on its skeleton and never writes text or
 * structure, so a mark made before an island hydrates cannot fail hydration (React #418 on
 * testnet, where dead avatars 404). It starts once the page has loaded and gone idle.
 */
import { act, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { ArtWatcher } from "../islands/ArtWatcher";
import { Art } from "../Art";

jest.mock("next/image", () => ({
  __esModule: true,
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- a test stand-in for next/image
  default: ({ fetchPriority: _f, ...props }: Record<string, unknown>) => <img {...props} />,
}));

let idle: (() => void) | null = null;

beforeEach(() => {
  idle = null;
  window.requestIdleCallback = ((cb: () => void) => {
    idle = cb;
    return 1;
  }) as typeof window.requestIdleCallback;
  window.cancelIdleCallback = jest.fn();
  document.body.innerHTML = `<div id="tile">${renderToStaticMarkup(<Art src="/a.png" name="SA" size={80} />)}</div>`;
});

const skeleton = () => document.querySelector<HTMLElement>("[data-art-skeleton]")!;
const img = () => document.querySelector<HTMLImageElement>("img[data-art-fallback]")!;

it("renders the initials on the server, inside the skeleton", () => {
  expect(skeleton().textContent).toBe("SA");
  expect(skeleton().hasAttribute("data-art-state")).toBe(false);
});

it("marks nothing until the page has loaded and gone idle", () => {
  render(<ArtWatcher />);
  img().dispatchEvent(new Event("error"));
  expect(skeleton().hasAttribute("data-art-state")).toBe(false);
  expect(idle).not.toBeNull();
});

it("marks a failed image as an attribute only: the skeleton's text and the nodes stay as served", () => {
  render(<ArtWatcher />);
  act(() => idle!());
  const before = document.getElementById("tile")!.innerHTML;
  img().dispatchEvent(new Event("error"));
  expect(skeleton().getAttribute("data-art-state")).toBe("failed");
  expect(skeleton().textContent).toBe("SA");
  expect(document.getElementById("tile")!.innerHTML.replace(" data-art-state=\"failed\"", "")).toBe(before);
});

it("marks a loaded image so its skeleton can lift", () => {
  render(<ArtWatcher />);
  act(() => idle!());
  img().dispatchEvent(new Event("load"));
  expect(skeleton().getAttribute("data-art-state")).toBe("loaded");
});

it("settles images that finished before it started", () => {
  Object.defineProperty(img(), "complete", { value: true });
  Object.defineProperty(img(), "naturalWidth", { value: 0 });
  render(<ArtWatcher />);
  act(() => idle!());
  expect(skeleton().getAttribute("data-art-state")).toBe("failed");
});
