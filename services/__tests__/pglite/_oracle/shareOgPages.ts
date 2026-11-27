// FROZEN ORACLE (2026-10-22, base b10763e6c): the pre-fold episode and poll cases of `resolvePage`
// (services/shareCards/resolve.ts: the episode in three statements one after another, the poll and the CTA
// config side by side in two), kept only so the parity test (shareCards.pglite.ts) proves the one-statement
// reads return the same page. Never import it from app code.
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodes, podcasts } from "@/db/schema";
import { getShareCardCta } from "@/services/appConfig/shareCardCta";
import { getPublicPoll } from "@/services/polls";
import type { ResolvedPage } from "@/services/shareCards/types";

const slugOf = (v: string) => v.trim().toLowerCase();

const PODCAST_COLS = { id: podcasts.id, slug: podcasts.slug, name: podcasts.name, imageUrl: podcasts.imageUrl, pageConfig: podcasts.pageConfig };

const empty = (ref: ResolvedPage["ref"]): ResolvedPage => ({
  ref,
  podcast: null,
  person: null,
  overrides: null,
  siteLabel: null,
  customTitle: null,
  ctaConfig: null,
  episode: null,
  poll: null,
});

export async function resolveEpisodePage(db: Db, ids: { podcast: string; episode: string }): Promise<ResolvedPage | null> {
  const [found] = await db.select(PODCAST_COLS).from(podcasts).where(eq(podcasts.slug, slugOf(ids.podcast))).limit(1);
  const podcast = found?.slug ? { ...found, name: found.name ?? found.slug } : null;
  if (!podcast) return null;
  const [row] = await db
    .select({ id: episodes.id, slug: episodes.slug, title: episodes.title, imageUrl: episodes.imageUrl })
    .from(episodes)
    .where(and(eq(episodes.podcastId, podcast.id), eq(episodes.slug, slugOf(ids.episode))))
    .limit(1);
  if (!row?.slug) return null;
  const ctaConfig = await getShareCardCta(db);
  const { pageConfig: _pageConfig, ...stripped } = podcast;
  return {
    ...empty({ page: "episode", ids: { podcast: podcast.slug, episode: row.slug } }),
    podcast: stripped,
    episode: { id: row.id, title: row.title, imageUrl: row.imageUrl },
    ctaConfig,
  };
}

export async function resolvePollPage(db: Db, slug: string): Promise<ResolvedPage | null> {
  const [poll, ctaConfig] = await Promise.all([getPublicPoll(db, slugOf(slug)), getShareCardCta(db)]);
  if (!poll) return null;
  const subject = poll.subject;
  return {
    ...empty({ page: "poll", ids: { poll: poll.slug } }),
    poll: {
      slug: poll.slug,
      question: poll.question,
      subject: subject?.name ?? null,
      room: subject?.type === "nomination" ? (subject.podcastName ?? null) : null,
      options: poll.options.slice(0, 3).map((o) => o.label),
    },
    ctaConfig,
  };
}
