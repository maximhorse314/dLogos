/**
 * Everything an image states, for the draw: the page's static facts (already
 * resolved) plus its live counts, built into the template's data by the
 * registry's builder, with the admin's overrides, the printed link and the
 * site-wide CTA applied. The draw route only.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures, profiles } from "@/db/schema";
import { buildShareImage, type NominationFacts, type NominationFanFacts, type ShareFactsByPage } from "@/lib/share-templates/builders";
import type { ShareImageRequest } from "@/lib/share-templates/registry";
import { applyOverridesToCandidate } from "@/lib/share-templates/shared/fromGenerateOpts";
import { withTemplateCta } from "@/lib/share-templates/shared/ctaConfig";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import { LIVE_MOMENTUM_WINDOW_DAYS } from "@/lib/share-templates/config";
import { logEvent } from "@/lib/errors";
import { podcastCardFacts, speakerCardFacts, speakerMomentumFacts } from "../boards";
import type { CandidateData, FanMark, SpeakerMomentumData } from "@/lib/share-templates/shared/types";
import type { RenderOptions } from "@/lib/share-templates/render";
import { getPublicPoll } from "@/services/polls";
import { loadCatalystCard } from "@/services/catalysts";
import { catalystCardData } from "@/lib/catalysts/cardData";
import { catalystPath } from "@/lib/catalysts/paths";
import { SITE_LABEL } from "@/lib/share-templates/shared/copy";
import { personName } from "../resolve";
import type { FanRow, ResolvedPage } from "../types";

const RECENT_VOTERS = 4;

/** A board read that failed answers `fallback`, logged: the card states less (a read we did not get is never a zero). */
function orLess<T>(read: Promise<T>, fallback: T): Promise<T> {
  return read.catch((error: unknown) => {
    logEvent("warn", "share cards: a board read failed, the card says less", { error: (error as Error)?.message ?? String(error) });
    return fallback;
  });
}

function publicName(full: string): string | null {
  const [first, ...rest] = full.trim().split(/\s+/);
  if (!first) return null;
  const initial = rest.join(" ").charAt(0);
  return initial ? `${first} ${initial}.` : first;
}

async function nominationCounts(db: Db, page: ResolvedPage): Promise<{ votes: number; recentVoters: FanMark[] }> {
  const pair = and(eq(nominationSignatures.podcastId, page.podcast!.id), eq(nominationSignatures.nomineeProfileId, page.person!.id));
  const [[count], recent] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(nominationSignatures).where(pair),
    db
      .select({
        firstName: nominationSignatures.firstName,
        lastName: nominationSignatures.lastName,
        displayName: nominationSignatures.displayName,
        image: profiles.imageUrl,
        slug: profiles.slug,
      })
      .from(nominationSignatures)
      .leftJoin(profiles, eq(profiles.id, nominationSignatures.signerId))
      .where(and(pair, eq(nominationSignatures.isPublic, true)))
      .orderBy(desc(nominationSignatures.createdAt))
      .limit(RECENT_VOTERS),
  ]);
  const recentVoters = recent
    .map((r) => ({ name: publicName(r.displayName || `${r.firstName} ${r.lastName}`), imageUrl: resolvePersonImage(r.image), slug: r.slug }))
    .filter((f): f is FanMark & { slug: string | null } => !!f.name);
  return { votes: Number(count?.n ?? 0), recentVoters };
}

/** A catalyst's own card (`nomination.catalyst-card`, its param their profile slug): their row on this nomination. */
async function catalystCardFacts(db: Db, page: ResolvedPage, request: ShareImageRequest): Promise<NominationFacts["catalystCard"] | null> {
  if (request.image !== "nomination.catalyst-card" || !request.param || page.ref.page !== "nomination") return null;
  const card = await loadCatalystCard(db, { podcastSlug: page.ref.ids.podcast, guestSlug: page.ref.ids.person, catalystSlug: request.param });
  if (!card) return null;
  const path = catalystPath({ x_handle: card.person.handle, slug: card.person.slug });
  return catalystCardData(card, `${SITE_LABEL}${path ?? ""}`, resolvePersonImage(card.person.imageUrl));
}

/** The page's facts in the shape its builders take, counts included. */
async function pageFacts(db: Db, page: ResolvedPage, request: ShareImageRequest): Promise<ShareFactsByPage[keyof ShareFactsByPage] | null> {
  switch (page.ref.page) {
    case "nomination": {
      const { podcast, person } = page;
      if (!podcast || !person) return null;
      const [{ votes, recentVoters }, catalystCard] = await Promise.all([nominationCounts(db, page), catalystCardFacts(db, page, request)]);
      return {
        card: {
          guest: { name: personName(person), imageUrl: resolvePersonImage(person.imageUrl) },
          podcast: { name: podcast.name, imageUrl: resolveShowImage(podcast.imageUrl) },
          votes,
          recentVoters,
        },
        customTitle: page.customTitle,
        ...(catalystCard ? { catalystCard } : null),
      } satisfies ShareFactsByPage["nomination"];
    }
    case "podcast": {
      const podcast = page.podcast!;
      // Best-effort, as before: a board read we did not get is never a zero; the card says less.
      const card = await orLess(podcastCardFacts(db, { id: podcast.id, name: podcast.name, image: resolveShowImage(podcast.imageUrl) }), {
        podcast: { name: podcast.name, imageUrl: resolveShowImage(podcast.imageUrl) },
        nominationsCount: null,
        votesTotal: null,
        topGuests: [],
      });
      return { card } satisfies ShareFactsByPage["podcast"];
    }
    case "speaker": {
      const person = page.person!;
      const pick = { id: person.id, name: personName(person), image: resolvePersonImage(person.imageUrl) };
      const [card, momentum] = await Promise.all([
        orLess(speakerCardFacts(db, pick), { speaker: { name: pick.name, imageUrl: pick.image }, showsCount: null, votesTotal: null, topShows: [] }),
        orLess<SpeakerMomentumData | undefined>(speakerMomentumFacts(db, { ...pick, windowDays: LIVE_MOMENTUM_WINDOW_DAYS }), undefined),
      ]);
      return { card, momentum } satisfies ShareFactsByPage["speaker"];
    }
    case "episode": {
      const episode = page.episode!;
      return {
        moment: {
          episodeTitle: episode.title,
          podcastName: page.podcast?.name ?? "",
          artworkUrl: resolveShowImage(episode.imageUrl ?? page.podcast?.imageUrl),
          seconds: Number(request.param ?? 0),
        },
      } satisfies ShareFactsByPage["episode"];
    }
    case "poll": {
      const poll = page.poll!;
      const live = await getPublicPoll(db, poll.slug);
      const votes = live ? live.votesCount : null;
      return { card: { ...poll, votes } } satisfies ShareFactsByPage["poll"];
    }
  }
}

function fanFacts(fan: FanRow | null): NominationFanFacts | null {
  if (!fan) return null;
  return {
    fan: fan.publicName ? { name: fan.publicName, imageUrl: resolvePersonImage(fan.imageUrl), slug: fan.slug } : null,
    comment: fan.comment,
    voterNumber: fan.signatureNumber,
    pledge: fan.pledge
      ? {
          amountCents: fan.pledge.amountCents,
          beneficiary: fan.pledge.organizationName ? { name: fan.pledge.organizationName, logoUrl: fan.pledge.organizationLogoUrl } : null,
        }
      : null,
    boostAmountCents: fan.boostCents,
  };
}

/** The template's data and render options for one image, or null when the page has nothing to draw. */
export async function drawInputs(
  db: Db,
  page: ResolvedPage,
  request: ShareImageRequest,
  fan: FanRow | null,
): Promise<{ item: CandidateData; opts: RenderOptions } | null> {
  const facts = await pageFacts(db, page, request);
  if (!facts) return null;
  const built = buildShareImage(request.image, facts as never, fanFacts(fan));
  const { item, renderOptions } = applyOverridesToCandidate(built, page.overrides, { siteLabel: page.siteLabel });
  return { item: withTemplateCta(item, page.ctaConfig), opts: renderOptions };
}
