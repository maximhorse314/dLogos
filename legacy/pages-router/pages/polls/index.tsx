import type { GetServerSideProps } from "next";
import Head from "next/head";
import { PollsIndex } from "@/components/polls";
import { loadPollsIndex } from "@/legacy/pages-router/lib/load-polls";
import { SITE_URL } from "@/lib/seo";
import type { Poll } from "@/services/polls";

/**
 * /polls — the index.
 *
 * SSR rather than ISR: vote counts move, and this is a browse surface a crawler
 * and a cold visitor both hit, so the CDN cache does the smoothing instead.
 */
interface Props {
  polls: Poll[];
}

export default function PollsPage({ polls }: Props) {
  const title = "Polls | dLogos";
  const description =
    "Vote on what happens next: which guest a show should push for, the shape of the episode, where the cause slice goes.";
  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={`${SITE_URL}/polls`} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={`${SITE_URL}/polls`} />
        <meta property="og:type" content="website" />
      </Head>
      <PollsIndex polls={polls} />
    </>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ res }) => {
  const { polls } = await loadPollsIndex();
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  return { props: { polls } };
};
