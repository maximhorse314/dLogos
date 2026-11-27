import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { artThumb, img } from "@/lib/landing/imageUrls";
import { optimizedImageSrc } from "@/lib/images/renderable";
import {
  initialsOf,
  payoffFromStatus,
  showCaption,
  speakerCaption,
  type Fan,
  type Payoff,
} from "@/lib/nominate/logic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { ViewerSwap } from "@/app/_shared/islands/viewer/ViewerSwap";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { loadPickerFavorites } from "../_lib/favoritesActions";
import { loadFans, loadPairStatus, loadShowRail, loadSpeakerRail, loadTeaser } from "../_lib/data";
import { resolveFlow } from "../_lib/flow";
import { flowHref, nominateFlowHref, parseFlowUrl, stepAfterVote, type FlowUrlState } from "../_lib/state";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { offerKey, readPledgeOffersNow } from "@/app/_shared/lib/pledgeOffers";
import { RailTiles, type RailTile } from "./RailTiles";
import { SOCKET_IMAGE_W } from "./Art";
import type { Mark, PickerPair, PickerRail, PickerSlots } from "./islands/PickerStage";
import { PublishTeaserOffers, type TeaserPair } from "./islands/teaser";
import { PickerStage } from "./islands/lazy";

/*
 * One image URL per mark, shared by the tile and the socket, so a picked tile's
 * image is the one the socket already has — no second fetch, no flash.
 * next/image does the per-size resizing.
 */
const speakerSrc = (s: LiveSpeaker) => (s.imageUrl ? img(s.imageUrl) : "");
const showSrc = (s: LiveShow) => (s.imageUrl ? artThumb(s.imageUrl, 440) : "");

/** A tile as a shuffle deals it (the socket's mark, without the caption). */
const toMark = (t: RailTile): Mark => ({ key: t.key, name: t.name, src: t.src, initials: t.initials });

export function speakerMark(s: LiveSpeaker): Mark {
  return { key: s.slug ?? s.key, name: s.name, src: speakerSrc(s), initials: initialsOf(s.name) };
}

export function showMark(s: LiveShow): Mark {
  return { key: s.slug, name: s.name, src: showSrc(s), initials: initialsOf(s.name) };
}

const speakerTile = (p: LiveSpeaker): RailTile => ({ key: p.slug!, name: p.name, meta: speakerCaption(p), src: speakerSrc(p), initials: initialsOf(p.name) });
const showTile = (w: LiveShow): RailTile => ({ key: w.slug, name: w.name, meta: showCaption(w), src: showSrc(w), initials: initialsOf(w.name) });

type RailRead = { items: (LiveSpeaker | LiveShow)[]; hasMore: boolean; failed: boolean };

/** A tile writes a slug into the URL, so a speaker without one cannot be picked. */
const tilesOf = (side: "speaker" | "show", read: RailRead) =>
  side === "speaker" ? (read.items as LiveSpeaker[]).filter((p) => p.slug).map(speakerTile) : (read.items as LiveShow[]).map(showTile);

/** The landing, which hosts the picker as its hero: picks stay on it until Vote now. */
const LANDING = "/";

type TeaserNomination = Awaited<ReturnType<typeof loadTeaser>>[number];

/**
 * A teaser pair's Vote now, for its pledge offer: the step after the vote (`stepAfterVote`, C1). In
 * the flow the pair becomes the fan's picks; on the landing hero it is the flow's quick entry, back
 * to the landing.
 */
function teaserVoteHref(n: TeaserNomination, state: FlowUrlState, hero: boolean, offer: boolean): string {
  return hero
    ? nominateFlowHref({ entry: "quick", podcast: n.show.slug, guest: n.speaker.slug, returnTo: LANDING, pledgeOffer: offer })
    : flowHref(stepAfterVote({ ...state, guest: n.speaker.slug, web: null, podcast: n.show.slug }, offer));
}

/**
 * The socket teaser: real nominations, each with a Vote now (both of its hrefs; the page's
 * `TeaserOffers` picks one). A pair without a profile slug is left out (the flow keys a pick by slug).
 */
function teaserPairs(nominations: TeaserNomination[], state: FlowUrlState, hero: boolean): TeaserPair[] {
  return nominations
    .filter((n) => n.face && n.show.imageUrl && n.speaker.slug)
    .map((n) => ({
      key: n.key,
      speakerSrc: optimizedImageSrc(n.face, SOCKET_IMAGE_W),
      showSrc: optimizedImageSrc(artThumb(n.show.imageUrl as string, 440), SOCKET_IMAGE_W),
      speakerName: n.speaker.name,
      showName: n.show.name,
      voteHref: teaserVoteHref(n, state, hero, false),
      pledgeHref: teaserVoteHref(n, state, hero, true),
      offerKey: offerKey({ podcastSlug: n.show.slug, nomineeSlug: n.speaker.slug ?? "" }),
      trackProps: {
        intent: "vote",
        hero_element: "socket_teaser",
        nominee_x_handle: n.speaker.handle,
        podcast_slug: n.show.slug,
        vote_count: n.votes,
      },
    }));
}

/** A rail's tiles as `RailTiles` draws them; signed in, the Favorites tab offers "Pick your favorites". */
function railTiles(side: "speaker" | "show", state: FlowUrlState, tiles: RailTile[], failed: boolean, { signedIn, hero }: { signedIn: boolean; hero: boolean }) {
  const rail = side === "speaker" ? state.speakerRail : state.showRail;
  const noun = side === "speaker" ? "Speakers" : "Shows";
  return (
    <RailTiles
      side={side}
      items={tiles}
      searching={rail.query !== ""}
      emptyCopy={signedIn ? `${noun} you pick show up here.` : `${noun} you pick show up here. Sign in to see your saved favorites.`}
      favorites={rail.tab === "favorites"}
      favoritesCta={signedIn && !hero}
      failed={failed}
    />
  );
}

/** A Favorites tab while a signed-in fan's own favourites load: two columns of tiles. */
function FavoritesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 px-4" aria-busy="true" aria-label="Loading your favorites">
      {Array.from({ length: 6 }).map((_, i) => (
        <Bone key={i} className="aspect-square w-full rounded-2xl" />
      ))}
    </div>
  );
}

/** A signed-in fan's Favorites tab (`loadPickerFavorites`): their favourites ahead of this session's picks. */
export async function ViewerFavoritesTiles({ side, state, account }: { side: "speaker" | "show"; state: FlowUrlState; account: string[] }) {
  const read = side === "speaker" ? await loadSpeakerRail(state.speakerRail, account) : await loadShowRail(state.showRail, account);
  return railTiles(side, state, tilesOf(side, read), read.failed, { signedIn: true, hero: false });
}

/**
 * One rail as the picker holds it, for the URL's rail state (`state`): the tiles (server markup),
 * the same tiles as marks (what a Shuffle deals and a pick fills its socket with) and, for the
 * speakers, the names the web lane's "already on dLogos?" gate reads. The flow's Favorites tab
 * differs for a signed-in fan: their copy loads in the browser (hint-gated `ViewerSwap`).
 */
export function pickerRail(side: "speaker" | "show", state: FlowUrlState, read: RailRead, hero: boolean): PickerRail {
  const tiles = tilesOf(side, read);
  const signedOut = railTiles(side, state, tiles, read.failed, { signedIn: false, hero });
  const tab = (side === "speaker" ? state.speakerRail : state.showRail).tab;
  return {
    tiles:
      hero || tab !== "favorites" ? (
        signedOut
      ) : (
        <ViewerSwap load={loadPickerFavorites.bind(null, side, flowHref(state))} pending={<FavoritesSkeleton />}>
          {signedOut}
        </ViewerSwap>
      ),
    items: tiles.map(toMark),
    hasMore: read.hasMore,
    matchTexts: side === "speaker" ? tiles.map((t) => `${t.name} ${t.key}`) : [],
  };
}

/**
 * The pair's live part: its status, then its faces (only for a pairing that exists: a "first"
 * pair has none). Both are live reads; a failed status is the payoff's "unknown".
 */
export async function pairPayoff(speaker: LiveSpeaker, show: LiveShow): Promise<{ payoff: Payoff; fans: Fan[] }> {
  const status = await loadPairStatus(speaker, show);
  const payoff = payoffFromStatus(speaker, show, status);
  return { payoff, fans: payoff.kind === "join" ? (await loadFans(show, speaker)).fans : [] };
}

/**
 * The picker's answer for a URL (`query`, as `queryOf` keys it), resolved as the page resolves it
 * (`resolveFlow`): both sides' marks (null for a slug that names no one), the made pair's voter
 * line (live; null without a whole pair), the server's pledge offer (C1) and the layout rail's
 * facts. Null when the URL belongs on another step. One answer for `loadPickerPair` (a pick in the
 * browser) and the page's holes (the URL the page is served for, `PickerHoles.tsx`).
 */
export async function pickerPairOf(query: string): Promise<PickerPair | null> {
  const resolution = await resolveFlow("vote", query);
  if (resolution.kind !== "ok") return null;
  const { speaker, show, rail, railFacts } = resolution.model;
  const live = speaker && show ? await pairPayoff(speaker, show) : { payoff: null, fans: [] };
  const marks = { speaker: speaker ? speakerMark(speaker) : null, show: show ? showMark(show) : null };
  return { ...live, pledgeOffered: rail.includes("pledge"), railFacts, marks };
}

/** The teaser pairs' pledge offers, `[offerKey, offered]`, at the content tier (one batched read). */
async function teaserOffersCached(): Promise<[string, boolean][] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "teaser offers",
    async () => {
      const pairs = (await loadTeaser()).flatMap((n) => (n.speaker.slug ? [{ podcastSlug: n.show.slug, nomineeSlug: n.speaker.slug }] : []));
      return Array.from((await readPledgeOffersNow(pairs)).entries());
    },
    { page: "nominate" },
  );
}

/**
 * The teaser's pledge offers, beside the built picker (it is built at deploy; an offer is content
 * tier): published to the stage (`PublishTeaserOffers`), whose teaser Vote now pends until then and
 * then links the step the server opens. `live`: the flow's `/nominate` reads per request, so its
 * shell keeps its deploy tier; the landing (rebuilt every 5 minutes for its numbers) reads at the
 * content tier. Takes no space. A failed read publishes nothing named: every pair takes the door.
 */
export async function TeaserOffers({ live }: { live: boolean }) {
  if (live) await connection();
  return <PublishTeaserOffers offers={(await teaserOffersCached()) ?? []} />;
}

/**
 * STEP ONE, BUILT AT DEPLOY: the picker with nothing picked (both rails, the socket teaser, their
 * image URLs), for the flow's `/nominate` and the landing hero (`hero`) alike. Nothing in it
 * depends on the URL: `PickerStage` applies the URL's picks, tabs and searches in the browser over
 * it. Its reads are awaited first (the same entries it then renders), so a failed one holds it for
 * seconds instead of baking a broken rail in until the next deploy (caching.md §1).
 *
 * `slots`: the flow page's per-request holes for its URL's pair (`PickerHoles.tsx`: the sockets'
 * marks, the voter line). JSX passed through untouched, so they are no part of the cache entry
 * and stream into their places in the built picker (`use cache` docs, "Interleaving").
 */
export async function BuiltPicker({ hero = false, slots }: { hero?: boolean; slots?: PickerSlots }) {
  "use cache";
  cacheLife("deploy");
  const state = parseFlowUrl({}, hero ? null : "vote");
  const [teaser, speakers, shows] = await Promise.all([loadTeaser(), loadSpeakerRail(state.speakerRail), loadShowRail(state.showRail)]);
  if (teaser.length === 0 || speakers.failed || shows.failed) cacheLife("seconds");
  return (
    <PickerStage
      speakerRail={pickerRail("speaker", state, speakers, hero)}
      showRail={pickerRail("show", state, shows, hero)}
      teaser={teaserPairs(teaser, state, hero)}
      hero={hero}
      slots={slots}
    />
  );
}
