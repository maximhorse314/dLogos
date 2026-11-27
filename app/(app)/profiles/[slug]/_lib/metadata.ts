import type { Metadata } from "next";
import type { ProfileView } from "./pageModel";

/**
 * The page's `<head>`, at parity with the Pages route's `ProfileSEOHead`: the
 * speaker ("Vote for X", with the live nomination / vote totals) or the fan
 * title and description, keywords, canonical, og/twitter cards and `robots`
 * (index, follow, like `ProfileSEOHead`).
 *
 * Deviation: the SEO copy follows the view the page RENDERS. The Pages route
 * picks it from node_type/the admin override alone and ignores `?view=fan`, so a
 * speaker opened as a fan got speaker metadata over a fan page. The canonical
 * URL carries no `?v=`, so what it renders — and describes — is unchanged.
 */
export function profileMetadata({
  view,
  name,
  bio,
  firstName,
  lastName,
  xHandle,
  canonicalUrl,
  image,
  totals,
  topPodcasts,
}: {
  view: ProfileView;
  name: string;
  bio: string | null;
  firstName: string | null;
  lastName: string | null;
  /** Without "@". */
  xHandle: string | null;
  canonicalUrl: string;
  image: string;
  /** Speaker view: distinct shows and total votes (the Pages route's two counts). */
  totals: { podcasts: number; votes: number } | null;
  /** Speaker view: the board's top five shows, for keywords. */
  topPodcasts: string[];
}): Metadata {
  const speaker = view === "speaker";
  let title: string;
  let description: string;
  let keywords: string;
  if (speaker) {
    const podcasts = totals?.podcasts ?? 0;
    const votes = totals?.votes ?? 0;
    const bioText = bio ? bio.substring(0, 150) : "";
    title = `dLogos | Vote for ${name}`;
    description = bio
      ? `Vote for ${name} on your favorite podcasts! ${bioText}${bioText.length >= 150 ? "..." : ""} Currently nominated for ${podcasts} podcast${podcasts === 1 ? "" : "s"} with ${votes} vote${votes === 1 ? "" : "s"} from fans.`
      : `Vote for ${name} on your favorite podcasts! See their podcast nominations and help get them booked on the shows you love. ${podcasts} nomination${podcasts === 1 ? "" : "s"}, ${votes} vote${votes === 1 ? "" : "s"}.`;
    keywords = `${name}, vote ${name}, ${name} podcast, ${name} podcast guest, nominate ${name}, ${name} nominations, podcast voting, podcast guest voting, ${xHandle ? `@${xHandle}` : ""}, ${topPodcasts.join(", ")}`;
  } else {
    title = `dLogos | ${name}`;
    description = bio
      ? `${name} on dLogos. ${bio.substring(0, 200)}${bio.length > 200 ? "..." : ""}`
      : `View ${name}'s profile on dLogos. See their activity, votes, and more!`;
    keywords = `${name}, dLogos profile, ${xHandle ? `@${xHandle}` : ""}`;
  }
  const imageAlt = speaker ? `${name} - Vote for podcast appearances` : `${name} on dLogos`;

  return {
    title,
    description,
    keywords,
    authors: [{ name }],
    alternates: { canonical: canonicalUrl },
    robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    openGraph: {
      type: "profile",
      url: canonicalUrl,
      title,
      description,
      siteName: "dLogos",
      locale: "en_US",
      images: [{ url: image, width: 1200, height: 630, alt: imageAlt }],
      ...(firstName ? { firstName } : {}),
      ...(lastName ? { lastName } : {}),
      ...(xHandle ? { username: `@${xHandle}` } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      site: "@dLogosxyz",
      creator: xHandle ? `@${xHandle}` : "@dLogosxyz",
      images: [{ url: image, alt: speaker ? `Vote for ${name} on podcasts` : `${name}'s profile on dLogos` }],
    },
    appleWebApp: { capable: true, title: speaker ? `Vote for ${name}` : `${name} on dLogos` },
    applicationName: "dLogos",
  };
}
