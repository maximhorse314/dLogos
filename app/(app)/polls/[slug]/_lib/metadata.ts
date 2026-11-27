import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import type { Poll } from "@/services/polls";
import type { ResolvedPage } from "@/services/shareCards";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { loadOgImage } from "@/app/_shared/share/ogImage";

/** "Bryan Johnson on The Joe Rogan Experience", the subject's name, or "dLogos". */
function subjectLine(poll: Poll): string {
  const subject = poll.subject;
  if (!subject) return "dLogos";
  return subject.podcastName && subject.type === "nomination" ? `${subject.name} on ${subject.podcastName}` : subject.name;
}

/**
 * The permalink's `<head>`, at parity with `pages/polls/[slug].tsx`'s `<Head>`:
 * title `<question> | dLogos`, description `<stake> N votes so far.`, the
 * canonical permalink (the REAL path), og:title = the question, og:description
 * prefixed with the subject line, `og:type=article`. The og:image is the poll's
 * own card (the registry's `poll.default`, drawn on the server: the card the
 * share dialog previews), else the subject's image made absolute; the twitter
 * tags carry the poll instead of the site defaults. `robots`: the helper's `index, follow`,
 * except a poll that is not open or decided (kept as the Pages route has it,
 * though only open/decided polls are read today). `ogPage`: the og chain's page facts, started in the
 * page's first wave (`startPageReads`), so the head does not read them after the gate.
 */
export async function pollMetadata(poll: Poll, ogPage?: Promise<ResolvedPage | null | undefined>): Promise<Metadata> {
  const url = `${SITE_URL}/polls/${poll.slug}`;
  const description = `${poll.stake} ${poll.votesCount.toLocaleString("en-US")} votes so far.`;
  const ogDescription = `${subjectLine(poll)} · ${description}`;
  const subjectImageRaw = unwrapProxiedImage(poll.subject?.image ?? "");
  const subjectImage = subjectImageRaw ? new URL(subjectImageRaw, SITE_URL).toString() : undefined;
  const image = (await loadOgImage({ page: "poll", ids: { poll: poll.slug } }, { fallbacks: [subjectImage] }, ogPage)).url;

  const base = pageMetadata({
    title: `${poll.question} | dLogos`,
    description,
    canonical: url,
    url,
    ...(image.startsWith("http") || subjectImage ? { image } : {}),
    // A hidden or draft poll can still be fetched by an admin; it is never indexed.
    ...(poll.status !== "open" && poll.status !== "decided" ? { robots: "noindex, nofollow" } : {}),
  });
  return {
    ...base,
    openGraph: { ...base.openGraph, title: poll.question, description: ogDescription, type: "article" },
    twitter: { ...base.twitter, title: poll.question, description: ogDescription },
  };
}

/**
 * The head when the poll could not be read (the gate `unavailable`): the real path's canonical and the
 * site's defaults, indexable (a failed read is never a 404, nor a `noindex`), so a bot that came during
 * a database blip gets a valid page it will read again, never an error.
 */
export function pollUnavailableMetadata(slug: string): Metadata {
  const url = `${SITE_URL}/polls/${slug}`;
  return pageMetadata({ title: "Poll | dLogos", canonical: url, url });
}

/** `QAPage` JSON-LD — the closest honest schema.org type for a question with suggested answers. */
export function pollJsonLd(poll: Poll) {
  return {
    "@context": "https://schema.org",
    "@type": "QAPage",
    mainEntity: {
      "@type": "Question",
      name: poll.question,
      text: poll.question,
      answerCount: poll.options.length,
      upvoteCount: poll.votesCount,
      suggestedAnswer: poll.options.map((o) => ({ "@type": "Answer", text: o.label, upvoteCount: o.votesCount })),
    },
  };
}
