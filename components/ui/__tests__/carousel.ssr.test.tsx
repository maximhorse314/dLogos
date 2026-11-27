import { renderToStaticMarkup } from "react-dom/server";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";

/**
 * EVERY CAROUSEL ON THE SITE WAS INVISIBLE IN SERVER-RENDERED HTML.
 *
 * `Carousel` rendered its content behind `opacity-0` until an effect, fired
 * after Embla mounted, flipped it to `opacity-100`. No effect runs during
 * `renderToStaticMarkup` — nothing does, on the server, ever — so the class
 * that reached the wire was always `opacity-0`. Content was there for a text
 * crawler to read; it was not there for anything that paints.
 *
 * This is the same class of defect as the ten sections LazyMount discarded
 * (`components/nomination/__tests__/lazyMountSsr.test.tsx`): correct data,
 * present in the DOM, invisible for a reason that had nothing to do with
 * whether it belonged on the page. It shipped on the nomination page's hero
 * share carousel and its "More voices on X" / "Where else should X appear"
 * related-nomination carousels, and on every other Carousel usage in the
 * codebase, because the gate lived in the ONE shared component.
 *
 * `renderToStaticMarkup` rather than a testing-library render: testing-library
 * mounts, which runs effects, and an effect is exactly what the broken version
 * depended on — a DOM-mounted test would have passed against the bug.
 *
 * Expect a "useLayoutEffect does nothing on the server" console warning here.
 * It is a testing artifact, not a real one: this suite's `testEnvironment` is
 * jsdom, so `window` exists even inside `renderToStaticMarkup`, and the
 * isomorphic-effect guard in carousel.tsx picks the real `useLayoutEffect`.
 * In actual production SSR there is no `window` at all, so the guard picks
 * plain `useEffect` there and the warning never fires.
 */
describe("Carousel in server-rendered markup", () => {
  it("is not hidden behind opacity-0 with no effects having run", () => {
    const html = renderToStaticMarkup(
      <Carousel>
        <CarouselContent>
          <CarouselItem>slide one</CarouselItem>
        </CarouselContent>
      </Carousel>
    );

    expect(html).toContain("slide one");
    expect(html).not.toMatch(/opacity-0/);
  });

  it("stays visible with a responsive multi-slide config, the case that motivated hiding it", () => {
    // The original justification for opacity-0 was THIS shape specifically: a
    // wide viewport corrects `currentSlidesToShow` up from the server's
    // single-column default, and the fade-in hid that correction. The fix
    // moves the correction into a layout effect instead of hiding the whole
    // carousel — assert the visibility half of that trade explicitly.
    const html = renderToStaticMarkup(
      <Carousel
        slidesToShow={1}
        responsive={{ md: { slidesToShow: 2, slidesToScroll: 1 }, lg: { slidesToShow: 3, slidesToScroll: 1 } }}
      >
        <CarouselContent>
          <CarouselItem>card</CarouselItem>
        </CarouselContent>
      </Carousel>
    );

    expect(html).not.toMatch(/opacity-0/);
  });

  it("renders the responsive slide width as plain CSS, not a JS-computed 1-column default", () => {
    /*
     * The opacity-0 fix above made the carousel visible, but its item width
     * still came from `currentSlidesToShow` state that only a client-side
     * layout effect ever updates -- so a client that never runs JS (a
     * crawler, a no-JS browser) got a single card per row at every viewport
     * width, regardless of the `responsive` config. See the screenshot this
     * was reported against: 3-up cards rendering as 1-up with JS disabled.
     * The fix moves the width to a `--dld-carousel-slides` custom property
     * set via `@media` queries in an inline <style> tag, so the browser's
     * CSS engine (not React state) picks the right width on first paint.
     */
    const html = renderToStaticMarkup(
      <Carousel
        slidesToShow={1}
        responsive={{ md: { slidesToShow: 2, slidesToScroll: 1 }, lg: { slidesToShow: 3, slidesToScroll: 1 } }}
      >
        <CarouselContent>
          <CarouselItem>card</CarouselItem>
        </CarouselContent>
      </Carousel>
    );

    expect(html).toContain("--dld-carousel-slides:1");
    expect(html).toMatch(/@media \(min-width:768px\)\{\.carousel-[\w-]+\{--dld-carousel-slides:2;\}\}/);
    expect(html).toMatch(/@media \(min-width:1024px\)\{\.carousel-[\w-]+\{--dld-carousel-slides:3;\}\}/);
    expect(html).toContain("calc(100% / var(--dld-carousel-slides, 1))");
  });
});
