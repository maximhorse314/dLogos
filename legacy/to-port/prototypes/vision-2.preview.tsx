import Head from "next/head";
import type { GetStaticProps } from "next";
import type { ReactElement } from "react";
import { VisionPage } from "@/prototypes/vision-2/components";

/**
 * The dLogos vision page for investors and advisors: the yin-yang of one
 * speaker and one show, the vortex of everyone around them, and the deck's
 * argument underneath. Renders BARE via getLayout: no app shell, no
 * providers. It needs none, every link is a plain href.
 */

/**
 * The `.preview` extension does NOT keep this page out of a production build,
 * it only renames the route (g53). Same guard every other prototype uses.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function VisionPrototypePage() {
  return (
    <>
      <Head>
        <title>dLogos · The world decides which conversations happen</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta name="viewport" content="minimum-scale=1, initial-scale=1, width=device-width, viewport-fit=cover" />
        <meta name="theme-color" content="#0e0b16" />
      </Head>
      <VisionPage />
    </>
  );
}

VisionPrototypePage.getLayout = (page: ReactElement) => page;
