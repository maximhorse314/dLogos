/**
 * A signed-in fan with dark stored (`localStorage.theme`, read by next-themes on the browser's first
 * render) gets a server-rendered light carousel that hydrates without a mismatch, then shows dark.
 * The real carousel and the real `useCardTheme`; next-themes stands in as it behaves: no theme on
 * the server, the stored one in the browser from the first render.
 */
import React from "react";
import { act } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { ShareImageCarousel, type ShareSlide } from "../ShareImageCarousel";
import { CARD_THEME_KEY, resetCardThemeChoiceForTests } from "../useCardTheme";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";

let onServer = false;
jest.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: onServer ? undefined : (window.localStorage.getItem("theme") ?? "light") }),
}));
jest.mock("../shareImageActions", () => ({ shareImageAction: jest.fn() }));
jest.mock("@/lib/share-templates/probe", () => ({ waitForShareImage: jest.fn(), probeShareImage: jest.fn() }));
jest.mock("next/image", () => ({
  __esModule: true,
  // eslint-disable-next-line @next/next/no-img-element -- a test stand-in for next/image
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} data-testid="slide-img" />,
}));
jest.mock("@/components/ui/carousel", () => ({
  Carousel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CarouselContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CarouselItem: ({ children, ...rest }: { children: React.ReactNode }) => <div {...rest}>{children}</div>,
  useCarouselMultiItem: () => ({ scrollPrev: jest.fn(), scrollNext: jest.fn(), canScrollPrev: false, canScrollNext: false }),
}));

const slides: ShareSlide[] = [{ key: "pd", request: { ref: { page: "podcast", ids: { podcast: "jre" } }, image: "podcast.default" }, alt: "Podcast" }];

let root: Root | null = null;
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  resetCardThemeChoiceForTests();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

/** Server-render, then hydrate in the browser; returns the container and every hydration complaint. */
function serverThenHydrate(): { container: HTMLElement; complaints: unknown[] } {
  onServer = true;
  const html = renderToString(<ShareImageCarousel slides={slides} themed />);
  onServer = false;
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  const complaints: unknown[] = [];
  const consoleError = jest.spyOn(console, "error").mockImplementation((...a) => void complaints.push(a));
  act(() => {
    root = hydrateRoot(container, <ShareImageCarousel slides={slides} themed />, {
      onRecoverableError: (e) => void complaints.push(e),
    });
  });
  consoleError.mockRestore();
  return { container, complaints };
}

const toggle = (c: HTMLElement) => c.querySelector("[data-share-card-theme]") as HTMLButtonElement;

it("server-renders light, hydrates cleanly with dark stored, then shows dark", () => {
  window.localStorage.setItem("theme", "dark");
  const { container, complaints } = serverThenHydrate();
  expect(complaints).toEqual([]);
  expect(toggle(container).getAttribute("data-share-card-theme")).toBe("dark");
  expect(toggle(container).getAttribute("aria-label")).toBe("Show the light card");
  expect(container.querySelector("img")?.getAttribute("src")).toMatch(/\/pdd\.jpg$/);
});

it("a stored card pick wins over the site theme, also without a mismatch", () => {
  window.localStorage.setItem("theme", "dark");
  window.sessionStorage.setItem(CARD_THEME_KEY, "light");
  const { container, complaints } = serverThenHydrate();
  expect(complaints).toEqual([]);
  expect(toggle(container).getAttribute("data-share-card-theme")).toBe("light");
  expect(toggle(container).getAttribute("aria-label")).toBe("Show the dark card");
  expect(container.querySelector("img")?.getAttribute("src")).toMatch(/\/pd\.jpg$/);
});
