import { renderToStaticMarkup } from "react-dom/server";
import {
  RelatedNominations,
  type NominationCardData,
} from "@/components/nomination/RelatedNominations";

/**
 * "MORE VOICES ON X" / "WHERE ELSE SHOULD X APPEAR" IN SERVER-RENDERED HTML.
 *
 * Reported directly: both sections render their heading but the cards under
 * it read as empty. Fetching the live page as Googlebot showed the opposite
 * of empty — a fully-formed card, real avatar, real `next/image` srcset — sitting
 * inside `class="...opacity-0"`. `RelatedNominations` mounts its cards through
 * the shared `Carousel` (`components/ui/carousel.tsx`), which hid every
 * carousel on the site behind that class until Embla mounted client-side; see
 * `components/ui/__tests__/carousel.ssr.test.tsx` for the fix at its source.
 *
 * This test pins the SAME fix at the call site the bug was reported against,
 * so a future change to either component that reintroduces the opacity gate —
 * from either direction — fails here too.
 */

function card(id: string): NominationCardData {
  return {
    id,
    speakerName: "Alice Johnson",
    speakerImage: "https://pbs.twimg.com/profile_images/1/a.jpg",
    podcastName: "The Joe Rogan Experience",
    podcastImage: "https://megaphone.imgix.net/podcasts/1/image.jpg",
    podcastId: "podcast-1",
    speakerHandle: "@alicejohnson",
    description: "",
    votes: 12,
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/alice-johnson-1ef6d8",
  };
}

describe("RelatedNominations in server-rendered markup", () => {
  it("renders 'More voices on X' cards visible, not behind opacity-0", () => {
    const html = renderToStaticMarkup(
      <RelatedNominations
        podcastName="The Joe Rogan Experience"
        speakerName="Michael Saylor"
        moreVoicesOnPodcast={[card("nom-1")]}
        whereElseShouldAppear={[]}
      />
    );

    expect(html).toContain("More voices on");
    expect(html).toContain("Alice Johnson");
    expect(html).not.toMatch(/opacity-0/);
  });

  it("renders 'Where else should X appear' cards visible, not behind opacity-0", () => {
    const html = renderToStaticMarkup(
      <RelatedNominations
        podcastName="The Joe Rogan Experience"
        speakerName="Michael Saylor"
        moreVoicesOnPodcast={[]}
        whereElseShouldAppear={[card("nom-2")]}
      />
    );

    expect(html).toContain("Where else should");
    expect(html).toContain("Alice Johnson");
    expect(html).not.toMatch(/opacity-0/);
  });

  it("still returns null with nothing to show, the common case for a single-nomination speaker", () => {
    const html = renderToStaticMarkup(
      <RelatedNominations
        podcastName="The Joe Rogan Experience"
        speakerName="Michael Saylor"
        moreVoicesOnPodcast={[]}
        whereElseShouldAppear={[]}
      />
    );

    expect(html).toBe("");
  });
});
