import type { GetServerSideProps } from "next";
import Head from "next/head";
import { PollDetail } from "@/components/polls";
import { loadPollDetail, type PollDetailData } from "@/legacy/pages-router/lib/load-polls";
import { SITE_URL } from "@/lib/seo";
import { readServerIdentity } from "@/utils/serverIdentity";
import { escapeForScriptTag } from "@/lib/seo/JsonLdScript";

/**
 * /polls/[slug] — a poll's permalink.
 *
 * SSR, because a crawler needs per-poll OG tags and a visitor needs current
 * counts. `QAPage` JSON-LD is the closest honest schema.org type for a question
 * with suggested answers.
 *
 * NOTE the username catch-all in next.config.js: `polls` is in its exclusion
 * list, so this route is never rewritten to /profiles/polls. That list is the
 * belt; `rewrites()` returning a plain array (afterFiles) is the braces.
 */
export default function PollPermalinkPage({ poll, votedOptionId, related }: PollDetailData) {
  const url = `${SITE_URL}/polls/${poll.slug}`;
  const subjectLine = poll.subject
    ? poll.subject.podcastName && poll.subject.type === "nomination"
      ? `${poll.subject.name} on ${poll.subject.podcastName}`
      : poll.subject.name
    : "dLogos";
  const description = `${poll.stake} ${poll.votesCount.toLocaleString("en-US")} votes so far.`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "QAPage",
    mainEntity: {
      "@type": "Question",
      name: poll.question,
      text: poll.question,
      answerCount: poll.options.length,
      upvoteCount: poll.votesCount,
      suggestedAnswer: poll.options.map((o) => ({
        "@type": "Answer",
        text: o.label,
        upvoteCount: o.votesCount,
      })),
    },
  };

  return (
    <>
      <Head>
        <title>{`${poll.question} | dLogos`}</title>
        <meta name="description" content={description} />
        <link rel="canonical" href={url} />
        {/* A hidden or draft poll can still be fetched by an admin; it must
            never be indexed. */}
        {poll.status !== "open" && poll.status !== "decided" && (
          <meta name="robots" content="noindex,nofollow" />
        )}
        <meta property="og:title" content={poll.question} />
        <meta property="og:description" content={`${subjectLine} · ${description}`} />
        <meta property="og:url" content={url} />
        <meta property="og:type" content="article" />
        {poll.subject?.image && <meta property="og:image" content={poll.subject.image} />}
        <meta name="twitter:card" content="summary_large_image" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(jsonLd)) }}
        />
      </Head>
      <PollDetail poll={poll} votedOptionId={votedOptionId} related={related} />
    </>
  );
}

export const getServerSideProps: GetServerSideProps<PollDetailData> = async ({ params, req, res }) => {
  const slug = typeof params?.slug === "string" ? params.slug : "";
  if (!slug) return { notFound: true };

  let profileId: string | null = null;
  try {
    profileId = readServerIdentity(req)?.profile_id ?? null;
  } catch {
    profileId = null;
  }

  const data = await loadPollDetail(slug, { profileId });
  if (!data) return { notFound: true };

  // A signed-in viewer's own vote is baked into this render, so it must not be
  // shared by the CDN.
  res.setHeader(
    "Cache-Control",
    profileId ? "private, no-store" : "public, s-maxage=60, stale-while-revalidate=300",
  );
  return { props: data };
};
