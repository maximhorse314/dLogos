import Head from "next/head";
import type { GetStaticProps } from "next";

import { DialogueWall } from "@/prototypes/dialogue-wall/components";

/**
 * The Dialogue Wall — every open nomination, drifting. Linked from the
 * Explore column of the landing/explore footer.
 *
 * Rendered through the normal app layout, NOT bare via getLayout: voting has
 * to be real, and the vote chokepoint needs the app's providers (auth session,
 * TanStack/SWR, the engage modal). A getLayout page gets none of them, so a
 * bare page could only ever fake a vote. Same shape as /explore, which is why
 * the two now behave identically.
 */

/**
 * The `.preview` extension does NOT keep this page out of a production build,
 * it only renames the route (g53). Same guard every other prototype uses.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function DialogueWallPrototypePage() {
  return (
    <>
      <Head>
        <title>dLogos · The Dialogue Wall</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <DialogueWall />
    </>
  );
}
