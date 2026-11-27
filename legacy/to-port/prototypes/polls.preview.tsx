import React from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { PollsIndex } from "@/prototypes/polls/components";

/**
 * The polls index, inside the real app shell (no getLayout override, so the
 * sidebar and navbar come along and the page follows the app theme). The
 * widgets themselves (PollCard, PollStrip, PollInline, usePollVotes) live in
 * prototypes/polls/components and are page-agnostic on purpose: the plan is
 * to dock them into show, guest and nomination pages, and the dock section
 * at the foot of this page shows both smaller forms doing exactly that.
 */

/**
 * The `.preview` extension does NOT keep this page out of a production build,
 * it only renames the route (g53). Same guard as the other prototypes: 404
 * unless previews are explicitly on.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function PollsPrototypePage() {
  return (
    <>
      <Head>
        <title>Polls | dLogos</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <PollsIndex />
    </>
  );
}
