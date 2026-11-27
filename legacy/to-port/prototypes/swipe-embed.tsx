import type { GetStaticProps } from "next";
import SEOHead from "@/components/SEOHead";
import { SwipeMini } from "@/prototypes/swipe/components";

/**
 * /prototypes/swipe-embed: the compact Swipe as another page would embed it,
 * inside the app's own layout, reading its deck from GET /api/v2/swipe/deck.
 * Local and preview builds only, like /swipe.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function SwipeEmbedPreview() {
  return (
    <>
      <SEOHead title="Swipe embed | dLogos" description="The compact Swipe, as other pages embed it." url="https://dlogos.xyz/prototypes/swipe-embed" robots="noindex,nofollow" />
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-10 px-4 py-10 md:flex-row md:items-start">
        <section className="flex-1">
          <h1 className="font-author text-[32px] font-semibold leading-tight tracking-[-0.02em] text-dld-ink">Swipe, embedded</h1>
          <p className="mt-3 max-w-[52ch] text-[16px] leading-relaxed text-gray-600">
            <code>{"<SwipeMini />"}</code> reads its own deck and votes through the same path as /swipe. It is shown here in a page column and in a 340px rail.
          </p>
          <div className="mt-8 max-w-[440px]">
            <SwipeMini />
          </div>
        </section>
        <aside className="w-full md:w-[340px]" aria-label="Rail">
          <SwipeMini />
        </aside>
      </div>
    </>
  );
}
