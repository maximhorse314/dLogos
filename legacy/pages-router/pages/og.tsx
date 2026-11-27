/**
 * GET /og — Server-side rendered share template page.
 *
 * Single page handling all share templates. Dispatches on ?template= query param.
 * Go's chromedp navigates here and screenshots at 1200×630.
 *
 * Query params:
 *   template  — guest_share (more templates added later)
 *   tone      — casual | thoughtful | rally | hype
 *   podcastSlug, xHandle — identifiers for data fetch
 *   customText — optional overlay text
 *
 * SSR fetches only the data needed to render (lean queries).
 * No app layout — uses getLayout to render bare.
 */

import React from "react";
import Head from "next/head";
import type { GetServerSideProps } from "next";
import type { ReactElement } from "react";

import { GuestShareTemplate } from "@/components/share/templates/GuestShareTemplate";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import { formatTwitterHandle } from "@/utils/utils";
import { SHARE_TONE_IDS, DEFAULT_TONE } from "@/lib/share-templates/config";
import type { ShareToneId, ShareTemplateId } from "@/lib/share-templates/types";

// ─── Types ───────────────────────────────────────────────────────────────────

const VALID_TEMPLATES: ShareTemplateId[] = [
  "guest_share",
  "speaker_share",
  "topic_share",
  "podcast_share",
];

interface GuestShareProps {
  template: "guest_share";
  guestName: string;
  podcastName: string;
  voteCount: number;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  toneId: ShareToneId;
  customText?: string;
}

// Discriminated union — add more templates here later
type OGPageProps = GuestShareProps;

// ─── Page Component ──────────────────────────────────────────────────────────

export default function OGPage(props: OGPageProps) {
  return (
    <>
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <style jsx global>{`
        html, body {
          margin: 0;
          padding: 0;
          overflow: hidden;
          background: transparent;
        }
      `}</style>
      {props.template === "guest_share" && (
        <GuestShareTemplate
          guestName={props.guestName}
          podcastName={props.podcastName}
          voteCount={props.voteCount}
          guestImageUrl={props.guestImageUrl}
          podcastImageUrl={props.podcastImageUrl}
          toneId={props.toneId}
          customText={props.customText}
        />
      )}
    </>
  );
}

// Render bare — no app layout, no providers
OGPage.getLayout = (page: ReactElement) => page;

// ─── SSR ─────────────────────────────────────────────────────────────────────

export const getServerSideProps: GetServerSideProps = async ({
  query,
  res,
}) => {
  res.setHeader("Cache-Control", "no-store");

  const template = query.template as string;
  if (!template || !VALID_TEMPLATES.includes(template as ShareTemplateId)) {
    return { notFound: true };
  }

  const toneId = SHARE_TONE_IDS.includes(query.tone as ShareToneId)
    ? (query.tone as ShareToneId)
    : DEFAULT_TONE;
  const customText =
    typeof query.customText === "string" ? query.customText.slice(0, 200) : undefined;

  switch (template) {
    case "guest_share":
      return fetchGuestShare(query, toneId, customText);
    default:
      return { notFound: true };
  }
};

// ─── Data Fetchers ───────────────────────────────────────────────────────────

async function fetchGuestShare(
  query: Record<string, string | string[] | undefined>,
  toneId: ShareToneId,
  customText?: string,
) {
  const podcastSlug = typeof query.podcastSlug === "string" ? query.podcastSlug : null;
  const xHandle = typeof query.xHandle === "string" ? query.xHandle : null;

  if (!podcastSlug || !xHandle) {
    return { notFound: true as const };
  }

  const supabase = createBackendSupabaseClient();
  const formattedHandle = formatTwitterHandle(xHandle);

  // Fetch podcast (lean — only what we render)
  const { data: podcast } = await supabase
    .from("podcasts")
    .select("id, name, image_url")
    .eq("slug", podcastSlug)
    .single();

  if (!podcast) {
    return { notFound: true as const };
  }

  // Fetch nomination + nominee
  const { data: nominations } = await supabase.rpc(
    "get_podcast_nomination_votes",
    {
      p_podcast_id: podcast.id,
      p_x_handle: formattedHandle,
      p_group_by_voter: false,
      p_include_podcast: false,
      p_include_votes_podcast: false,
      p_include_votes_nominee: false,
      p_include_votes_voter: false,
    },
  );

  if (!nominations?.length) {
    return { notFound: true as const };
  }

  const nomination = nominations[0];
  const nominee = nomination.nominee;
  const guestName = [nominee?.first_name, nominee?.last_name]
    .filter(Boolean)
    .join(" ") || xHandle.replace(/^@/, "");

  const props: GuestShareProps = {
    template: "guest_share",
    guestName,
    podcastName: podcast.name,
    voteCount: nomination.votes_count ?? 0,
    toneId,
    ...(customText && { customText }),
    ...(nominee?.image_url && {
      guestImageUrl: getProxiedImageUrl(nominee.image_url),
    }),
    ...(podcast.image_url && {
      podcastImageUrl: getProxiedImageUrl(podcast.image_url),
    }),
  };

  return { props };
}
