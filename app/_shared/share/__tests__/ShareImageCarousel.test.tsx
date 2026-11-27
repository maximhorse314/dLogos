/**
 * The one share carousel: a slide is an image at its deterministic address with the skeleton as
 * its fallback; only a slide that has been on screen loads; a missing image asks ONE Server Action
 * (fire and forget) and polls storage, then reloads; at the cap the skeleton stays and a tap
 * retries. The link around it hears which slide is on screen and whether its image exists.
 */
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ShareImageCarousel, type ShareSlide, type ShownSlide } from "../ShareImageCarousel";
import { NominationShareCarousel } from "@/app/(app)/podcasts/[slug]/guests/[xHandle]/_components/islands/NominationShareCarousel";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";

const shareImageAction = jest.fn(async (..._a: unknown[]) => ({ success: true, data: { url: "u", token: null, requestedAt: "" } }));
jest.mock("../shareImageActions", () => ({ shareImageAction: (...a: unknown[]) => shareImageAction(...a) }));
const waitForShareImage = jest.fn(async (..._a: unknown[]) => true);
jest.mock("@/lib/share-templates/probe", () => ({
  waitForShareImage: (...a: unknown[]) => waitForShareImage(...a),
  probeShareImage: jest.fn(async () => "exists"),
}));
jest.mock("../useCardTheme", () => ({ useCardTheme: () => ({ theme: "light", choose: jest.fn() }) }));
jest.mock("next/image", () => ({
  __esModule: true,
  default: ({ src, alt, onLoad, onError }: { src: string; alt: string; onLoad?: () => void; onError?: () => void }) => (
    // eslint-disable-next-line @next/next/no-img-element -- a test stand-in for next/image
    <img src={src} alt={alt} data-testid="slide-img" onLoad={onLoad} onError={onError} />
  ),
}));

type Api = { selectedScrollSnap: () => number; on: (e: string, fn: () => void) => void; off: () => void; scrollTo: (i: number) => void };
const carousel = { select: (_i: number) => {} };
jest.mock("@/components/ui/carousel", () => {
  const ReactActual = jest.requireActual("react") as typeof React;
  return {
    Carousel: ({ setApi, children }: { setApi: (api: Api) => void; children: React.ReactNode }) => {
      ReactActual.useEffect(() => {
        let current = 0;
        let listener = () => {};
        setApi({ selectedScrollSnap: () => current, on: (_e, fn) => (listener = fn), off: () => {}, scrollTo: (i) => ((current = i), listener()) });
        carousel.select = (i) => {
          current = i;
          listener();
        };
      }, []);
      return <div>{children}</div>;
    },
    CarouselContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    CarouselItem: ({ children, ...rest }: { children: React.ReactNode }) => <div {...rest}>{children}</div>,
    useCarouselMultiItem: () => ({ scrollPrev: jest.fn(), scrollNext: jest.fn(), canScrollPrev: false, canScrollNext: true }),
  };
});

const ref = { page: "nomination" as const, ids: { podcast: "jre", person: "carmack" } };
const slides: ShareSlide[] = [
  { key: "gd", request: { ref, image: "nomination.default" }, alt: "Default", filename: "d.jpg" },
  { key: "gh", request: { ref, image: "nomination.hype" }, alt: "Hype", filename: "h.jpg" },
  { key: "c-2", src: "https://sb.test/c2.jpg", token: "c2", alt: "Custom 2" },
];
const base = "https://sb.test/storage/v1/object/public/seo-images/share/nomination/jre/carmack";

beforeEach(() => jest.clearAllMocks());

it("loads only the slide on screen, from its deterministic slug address, the skeleton until it loads", async () => {
  const shown = jest.fn();
  render(<ShareImageCarousel slides={slides} onShown={shown} />);
  const imgs = screen.getAllByTestId("slide-img");
  expect(imgs).toHaveLength(1);
  expect(imgs[0].getAttribute("src")).toBe(`${base}/gd.jpg`);
  expect(document.querySelector("[data-share-card=gd] [data-share-card-state=pending]")).not.toBeNull();
  expect(shown).toHaveBeenLastCalledWith(expect.objectContaining({ index: 0, ready: false, token: null }));
  await act(async () => fireEvent.load(imgs[0]));
  expect(document.querySelector("[data-share-card=gd] [data-share-card-state=ready]")).not.toBeNull();
  expect(shown).toHaveBeenLastCalledWith(expect.objectContaining({ index: 0, ready: true, token: null }));
  expect(shareImageAction).not.toHaveBeenCalled();
});

it("asks for a missing image once, polls storage, then shows it; the link names it only then", async () => {
  let last: ShownSlide | null = null;
  render(<ShareImageCarousel slides={slides} onShown={(s) => (last = s)} />);
  await act(async () => carousel.select(1));
  const img = screen.getAllByTestId("slide-img").find((i) => i.getAttribute("src")?.endsWith("/gh.jpg"))!;
  await act(async () => fireEvent.error(img));
  expect(shareImageAction).toHaveBeenCalledTimes(1);
  expect(shareImageAction).toHaveBeenCalledWith({ ref, image: "nomination.hype" });
  expect(waitForShareImage).toHaveBeenCalledWith(`${base}/gh.jpg`, expect.objectContaining({ signal: expect.any(AbortSignal) }));
  const reloaded = screen.getAllByTestId("slide-img").find((i) => i.getAttribute("src") === `${base}/gh.jpg?r=1`)!;
  expect(last).toMatchObject({ index: 1, ready: false });
  await act(async () => fireEvent.load(reloaded));
  expect(last).toMatchObject({ index: 1, ready: true, token: "gh" });
});

it("keeps the skeleton at the backoff cap, and a tap retries", async () => {
  waitForShareImage.mockResolvedValueOnce(false);
  render(<ShareImageCarousel slides={slides} />);
  await act(async () => fireEvent.error(screen.getByTestId("slide-img")));
  expect(screen.queryByTestId("slide-img")).toBeNull();
  const retry = document.querySelector("[data-share-card-retry]") as HTMLButtonElement;
  expect(retry).not.toBeNull();
  expect(document.querySelector("[data-share-card=gd] [data-share-card-state=pending]")).not.toBeNull();
  await act(async () => fireEvent.click(retry));
  expect(screen.getByTestId("slide-img").getAttribute("src")).toBe(`${base}/gd.jpg`);
  await act(async () => fireEvent.error(screen.getByTestId("slide-img")));
  expect(shareImageAction).toHaveBeenCalledTimes(2);
});

it("names an uploaded card by its slot once it loads", async () => {
  let last: ShownSlide | null = null;
  render(<ShareImageCarousel slides={slides} onShown={(s) => (last = s)} />);
  await act(async () => carousel.select(2));
  const img = screen.getAllByTestId("slide-img").find((i) => i.getAttribute("src") === "https://sb.test/c2.jpg")!;
  await act(async () => fireEvent.load(img));
  expect(last).toMatchObject({ index: 2, ready: true, token: "c2" });
  expect(shareImageAction).not.toHaveBeenCalled();
});

it("the nomination section offers the five vote cards by the pairing's slugs, then the uploads", () => {
  render(<NominationShareCarousel podcast="jre" person="carmack" guestName="John Carmack" podcastName="JRE" customSlides={[{ slot: 3, imageUrl: "https://sb.test/c3.jpg" }]} fileStem="dlogos-carmack" />);
  const keys = Array.from(document.querySelectorAll("[data-share-card]")).map((el) => el.getAttribute("data-share-card"));
  expect(keys).toEqual(["nomination.default", "nomination.casual", "nomination.thoughtful", "nomination.rally", "nomination.hype", "c-3"]);
  expect(screen.getByTestId("slide-img").getAttribute("src")).toBe(`${base}/gd.jpg`);
});
