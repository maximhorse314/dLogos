/**
 * Canvas Share candidates — the browser half: fonts, images, then draw.
 *
 * Every image load is allowed to fail (a cold CDN, a dead pbs.twimg URL, a
 * missing artwork are ordinary) and the draw degrades to initials. Image URLs
 * arrive already resolved by the loader (`getAvatarImageUrl` for a bare profile
 * filename, `lib/images/renderable` for the rest); `loadImageCORS` sends
 * whatever is still external through Next's optimizer (same-origin) so the
 * canvas never taints and `toBlob` keeps working.
 */

import { ensureShareFonts } from "./shared/fonts";
import { loadImageCORS } from "./shared/loadImage";
import { paletteFor, type CandidatePalette, type CandidateTheme } from "./shared/palette";
import type { CandidateData, CandidateKind } from "./shared/types";
import type { CandidateImages, PhotoAsk, PhotoSlot, PhotoSlots } from "./shared/images";
import { W, H } from "./shared/draw-shared";
import { withTemplateCta } from "./shared/ctaConfig";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";
import { drawNominationDefault } from "./nomination/draw-nomination";
import { drawNominationMilestone } from "./nomination/draw-nomination-milestone";
import { drawNominationVoices } from "./nomination/draw-nomination-voices";
import { drawNominationQuestion } from "./nomination/draw-nomination-question";
import { drawNominationCatalyst } from "./nomination/draw-nomination-catalyst";
import { drawNominationGeneric } from "./nomination/draw-nomination-generic";
import { drawNominationInvitation } from "./nomination/draw-nomination-invitation";
import { drawNominationConfirmed, drawNominationEpisode, drawNominationVideo } from "./nomination/draw-nomination-outcome";
import { drawNominationJourney, journeyDrawnPriors } from "./nomination/draw-nomination-journey";
import { drawPodcastDefault } from "./podcast/draw-podcast";
import { drawPodcastLeaderboard } from "./podcast/draw-podcast-leaderboard";
import { drawSpeakerDefault } from "./speaker/draw-speaker";
import { drawSpeakerMomentum } from "./speaker/draw-speaker-momentum";
import { drawSpeakerCrowd, drawSpeakerPlinth, drawSpeakerTally } from "./speaker/draw-speaker-print";
import { drawSpeakerDuel, drawSpeakerRooms, drawSpeakerTallyCentred } from "./speaker/draw-speaker-redesign";
import {
  WALL_MAX_FACES,
  drawPodcastBoard,
  drawPodcastCrowd,
  drawPodcastDuel,
  drawPodcastPodium,
  drawPodcastWall,
} from "./podcast/draw-podcast-print";
import {
  drawNominationFirstMovers,
  drawNominationNextRung,
  drawNominationRallyPoster,
  drawNominationToTheHost,
  drawNominationVoters,
} from "./nomination/draw-nomination-print";
import { drawPledgeBacker, drawPledgeBackers, drawPledgeFounding, drawPledgeMilestone, drawPledgePot } from "./pledge/draw-pledge";
import { drawPledgeCause, drawPledgeFigure, drawPledgePair } from "./pledge/draw-pledge-card";
import { drawNominationVoter } from "./nomination/draw-voter-card";
import { drawNominationBoost } from "./boost/draw-backer-card";
import { drawEpisodeMoment } from "./episode/draw-episode-moment";
import { drawPoll } from "./poll/draw-poll";
import { drawCatalystCard } from "./nomination/draw-catalyst-card";

const WORDMARK: Record<CandidateTheme, string> = {
  light: "/dLogos_full_text_black.svg",
  dark: "/dLogos_full_text_white.svg",
};
const WORDMARK_PNG: Record<CandidateTheme, string> = {
  light: "/dLogos_full_text_black.png",
  dark: "/dLogos_full_text_white.png",
};

/** The voter card's ballot-box artwork, drawn `center / cover`. */
const VOTER_CARD_ART = "/images/share/voter_seo_bg_v1.jpg";

/** The 2026-10 cards' cream field (light theme; the dark field is drawn). */
const VOTE_CARD_ART = "/images/share/nomination_bg_cream_v2.jpg";

/** The other families redrawn to the 2026-10 designs (nominations, speakers, podcasts); they share the vote card's cream field. */
const CREAM_ART_KINDS: ReadonlySet<CandidateData["kind"]> = new Set<CandidateData["kind"]>([
  "nomination-voices",
  "nomination-question",
  "nomination-catalyst",
  "nomination-milestone",
  "nomination-generic",
  "nomination-invitation",
  "nomination-pledge-founding",
  "nomination-pledge-cause",
  "nomination-pledge-figure",
  "nomination-pledge-pair",
  "nomination-voters",
  "nomination-next-rung",
  "nomination-to-the-host",
  "nomination-first-movers",
  "nomination-rally-poster",
  "speaker-default",
  "speaker-momentum",
  "speaker-rooms",
  "speaker-tally-centred",
  "speaker-duel",
  "podcast-default",
  "podcast-leaderboard",
]);

let mediumLoaded: Promise<void> | null = null;

/**
 * The shipped loader brings Author 400 / 600 / 700; the delphi display weight is
 * 500 (heroTitle), so load Medium as well. Idempotent, non-fatal.
 */
export function ensureCandidateFonts(): Promise<void> {
  if (mediumLoaded) return mediumLoaded;
  mediumLoaded = (async () => {
    await ensureShareFonts();
    try {
      const face = new FontFace("Author", "url(/fonts/Author/Author-Medium.woff2)", { weight: "500", style: "normal" });
      document.fonts.add(await face.load());
      await document.fonts.load("500 40px \"Author\"");
    } catch (err) {
      console.warn("[canvas-share/candidates] Author Medium failed to load", err);
    }
    try {
      // The 2026-10 cards set 460 / 540, which only the variable font has. Its own
      // family name, so it never competes with the static faces other cards use.
      const face = new FontFace("AuthorVar", "url(/fonts/Author/Author-Variable.woff2)", { weight: "200 700", style: "normal" });
      document.fonts.add(await face.load());
      await document.fonts.load("460 40px \"AuthorVar\"");
    } catch (err) {
      console.warn("[canvas-share/candidates] Author variable failed to load", err);
    }
  })();
  return mediumLoaded;
}

export interface RenderOptions {
  /** A per-render background photo (already proxied), drawn under a paper scrim. */
  backgroundUrl?: string | null;
  /**
   * How images are fetched. The browser default (`loadImageCORS`) proxies
   * external hosts so the canvas never taints; the server renderer
   * (`services/shareCards/draw/render.ts`) passes its own. A template's photo
   * comes with its `PhotoAsk` (slot, role, profile slug); the card's own assets
   * (wordmark, art, background) come without one.
   */
  loadImage?: (url: string, photo?: PhotoAsk) => Promise<HTMLImageElement | null>;
  /**
   * The site-wide CTA config to layer under the card's own `cta`. Omitted, the
   * stored config is read (`fetchShareCardCta`); the admin editor passes its
   * unsaved draft so the previews move as it types. `null` applies none.
   */
  ctaConfig?: ShareCardCtaConfig | null;
}

const PAIR = { person: "primary", show: "primary" } as const;

/**
 * THE photo slots of every template, each classified (`PhotoRole`): a dead
 * primary photo withholds a stored card, a dead secondary avatar is drawn as the
 * template's initials placeholder and logged. `satisfies` makes a template
 * without a row a compile error; `drawEveryEntry.test.ts` pins that each row
 * lists exactly the slots `loadCandidateImages` asks for.
 */
export const PHOTO_SLOTS = {
  "nomination-default": { ...PAIR, fans: "secondary" },
  "nomination-milestone": PAIR,
  "nomination-voices": { ...PAIR, voices: "secondary" },
  "nomination-question": PAIR,
  "nomination-catalyst": { ...PAIR, catalyst: "primary" },
  "nomination-generic": PAIR,
  "nomination-invitation": PAIR,
  "nomination-confirmed": PAIR,
  "nomination-episode-live": { thumb: "primary" },
  "nomination-video": { thumb: "primary", fans: "secondary" },
  "nomination-journey": { ...PAIR, shows: "primary" },
  "nomination-voters": { ...PAIR, fans: "secondary" },
  "nomination-next-rung": { person: "primary" },
  "nomination-to-the-host": PAIR,
  "nomination-first-movers": PAIR,
  "nomination-rally-poster": { ...PAIR, fans: "secondary" },
  "nomination-pledge-pot": { thumb: "primary" },
  "nomination-pledge-milestone": PAIR,
  "nomination-pledge-backers": { fans: "secondary" },
  "nomination-pledge-backer": PAIR,
  "nomination-pledge-founding": PAIR,
  "nomination-pledge-cause": { thumb: "primary", fans: "secondary" },
  "nomination-pledge-figure": { thumb: "primary" },
  "nomination-pledge-pair": PAIR,
  "podcast-default": { show: "primary" },
  "podcast-leaderboard": { show: "primary", people: "primary" },
  "podcast-board": { show: "primary" },
  "podcast-wall": { people: "primary" },
  "podcast-duel": { show: "primary", people: "primary" },
  "podcast-crowd": { show: "primary", fans: "secondary" },
  "podcast-podium": { people: "primary" },
  "speaker-default": { person: "primary", shows: "primary" },
  "speaker-momentum": { person: "primary", shows: "primary" },
  "speaker-tally": { person: "primary" },
  "speaker-tally-centred": { person: "primary" },
  "speaker-rooms": { shows: "primary" },
  "speaker-duel": { person: "primary", shows: "primary" },
  "speaker-crowd": { person: "primary", fans: "secondary" },
  "speaker-plinth": { person: "primary" },
  "nomination-voter": PAIR,
  "nomination-boost": PAIR,
  "episode-moment": { thumb: "primary" },
  "poll-default": {},
  "nomination-catalyst-card": { ...PAIR, catalyst: "primary" },
} as const satisfies { [K in CandidateKind]: PhotoSlots };

/**
 * Resolve the images a candidate's template draws, in parallel, and no others: on
 * the server a photo that does not load stops the card, so one the template leaves
 * out must not be asked for (`drawEveryEntry.test.ts` pins that every photo asked
 * for is visible on the card).
 */
export async function loadCandidateImages(item: CandidateData, theme: CandidateTheme, opts?: RenderOptions): Promise<CandidateImages> {
  const load: (url: string, photo?: PhotoAsk) => Promise<HTMLImageElement | null> = opts?.loadImage ?? loadImageCORS;
  /** The card's own asset (wordmark, art, background). */
  const img = async (url: string | null | undefined): Promise<HTMLImageElement | null> =>
    url ? load(url).catch(() => null) : null;
  /** A photo in one of the template's slots, asked for with that slot's role (`PHOTO_SLOTS`; an undeclared slot is primary). */
  const slots: PhotoSlots = PHOTO_SLOTS[item.kind];
  const photo = async (slot: PhotoSlot, url: string | null | undefined, slug?: string | null): Promise<HTMLImageElement | null> =>
    url ? load(url, { slot, role: slots[slot] ?? "primary", slug }).catch(() => null) : null;
  /** The SVG wordmark, else its PNG twin. */
  const mark = async (t: CandidateTheme): Promise<HTMLImageElement | null> =>
    (await load(WORDMARK[t]).catch(() => null)) ?? load(WORDMARK_PNG[t]).catch(() => null);
  const wm = mark(theme);
  const bg = img(opts?.backgroundUrl);
  const art = theme === "light" && CREAM_ART_KINDS.has(item.kind) ? img(VOTE_CARD_ART) : null;
  const withBg = async (images: Omit<CandidateImages, "background">): Promise<CandidateImages> => ({
    ...images,
    cardArt: images.cardArt ?? (await art),
    background: await bg,
  });
  switch (item.kind) {
    case "nomination-default": {
      const d = item.data;
      const tone = d.tone ?? "default";
      const art = theme === "light" && tone !== "thoughtful" ? img(VOTE_CARD_ART) : null;
      // Only the default and rally tones carry the vote chip, with up to three voters' hexes.
      const chip = (tone === "default" || tone === "rally") && d.votes !== null ? (d.recentVoters ?? []).slice(0, 3) : [];
      const [w, person, show, fans, cardArt] = await Promise.all([
        wm,
        photo("person", d.guest.imageUrl),
        photo("show", d.podcast.imageUrl),
        Promise.all(chip.map((f) => photo("fans", f.imageUrl, f.slug))),
        art,
      ]);
      return withBg({ wordmark: w, person, show, fans, cardArt });
    }
    case "nomination-milestone":
    case "nomination-first-movers":
    case "nomination-to-the-host":
    case "nomination-pledge-milestone":
    case "nomination-pledge-founding":
    case "nomination-pledge-pair": {
      const d = item.data;
      const [w, person, show] = await Promise.all([wm, photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl)]);
      return withBg({ wordmark: w, person, show });
    }
    case "nomination-voices": {
      const d = item.data;
      const [w, person, show, voices] = await Promise.all([
        wm,
        photo("person", d.guest.imageUrl),
        photo("show", d.podcast.imageUrl),
        Promise.all(d.quotes.slice(0, 3).map((q) => photo("voices", q.imageUrl, q.slug))),
      ]);
      return withBg({ wordmark: w, person, show, voices });
    }
    case "nomination-question": {
      // The asker is named, not pictured.
      const d = item.data;
      const [w, person, show] = await Promise.all([wm, photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl)]);
      return withBg({ wordmark: w, person, show });
    }
    case "nomination-catalyst": {
      const d = item.data;
      const [w, person, show, catalyst] = await Promise.all([wm, photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl), photo("catalyst", d.catalyst?.imageUrl)]);
      return withBg({ wordmark: w, person, show, catalyst });
    }
    case "nomination-generic":
    case "nomination-invitation":
    case "nomination-confirmed": {
      const d = item.data;
      const [w, person, show] = await Promise.all([wm, photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl)]);
      return withBg({ wordmark: w, person, show });
    }
    case "nomination-episode-live": {
      // The episode's own thumbnail carries the pair.
      const d = item.data;
      const [w, thumb] = await Promise.all([wm, photo("thumb", d.thumbnailUrl)]);
      return withBg({ wordmark: w, thumb });
    }
    case "nomination-video": {
      const d = item.data;
      const [w, thumb, fan] = await Promise.all([wm, photo("thumb", d.thumbnailUrl), photo("fans", d.fan?.imageUrl, d.fan?.slug)]);
      return withBg({ wordmark: w, thumb, fans: [fan] });
    }
    case "nomination-journey": {
      const d = item.data;
      // The SAME slice the draw uses (the last chairs when collapsed), so
      // `shows[i]` stays aligned with the chair it decorates.
      const [w, person, show, shows] = await Promise.all([
        wm,
        photo("person", d.guest.imageUrl),
        photo("show", d.podcast.imageUrl),
        Promise.all(journeyDrawnPriors(d.priorShows).drawn.map((sh) => photo("shows", sh.imageUrl))),
      ]);
      return withBg({ wordmark: w, person, show, shows });
    }
    case "nomination-voters": {
      const d = item.data;
      const [w, person, show, fans] = await Promise.all([
        wm,
        photo("person", d.guest.imageUrl),
        photo("show", d.podcast.imageUrl),
        Promise.all((d.recentVoters ?? []).slice(0, 4).map((f) => photo("fans", f.imageUrl, f.slug))),
      ]);
      return withBg({ wordmark: w, person, show, fans });
    }
    case "nomination-rally-poster": {
      // The vote chip pictures the latest voter only.
      const d = item.data;
      const latest = d.votes !== null ? (d.recentVoters ?? []).slice(0, 1) : [];
      const [w, person, show, fans] = await Promise.all([wm, photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl), Promise.all(latest.map((f) => photo("fans", f.imageUrl, f.slug)))]);
      return withBg({ wordmark: w, person, show, fans });
    }
    case "nomination-next-rung": {
      const d = item.data;
      const [w, person] = await Promise.all([wm, photo("person", d.guest.imageUrl)]);
      return withBg({ wordmark: w, person });
    }
    // The beneficiary's logo rides in `thumb` and a backer's photo in `fans`, the
    // slots the other families already have.
    case "nomination-pledge-pot": {
      const d = item.data;
      const [w, logo] = await Promise.all([wm, photo("thumb", d.beneficiary?.logoUrl)]);
      return withBg({ wordmark: w, thumb: logo });
    }
    case "nomination-pledge-backers": {
      const d = item.data;
      const [w, fans] = await Promise.all([wm, Promise.all(d.backers.slice(0, 5).map((b) => photo("fans", b.imageUrl, b.slug)))]);
      return withBg({ wordmark: w, fans });
    }
    case "nomination-pledge-cause": {
      const d = item.data;
      const [w, logo, fan] = await Promise.all([wm, photo("thumb", d.beneficiary?.logoUrl), photo("fans", d.backer?.imageUrl, d.backer?.slug)]);
      return withBg({ wordmark: w, thumb: logo, fans: [fan] });
    }
    case "nomination-pledge-figure": {
      const d = item.data;
      const [w, logo] = await Promise.all([wm, photo("thumb", d.beneficiary?.logoUrl)]);
      return withBg({ wordmark: w, thumb: logo });
    }
    case "nomination-pledge-backer": {
      // The shipped backer card wants the WHITE wordmark whatever the theme:
      // it draws its own near-black ground rather than the register's paper.
      const d = item.data;
      const [w, person, show] = await Promise.all([
        mark("dark"),
        photo("person", d.guest.imageUrl),
        photo("show", d.podcast.imageUrl),
      ]);
      return withBg({ wordmark: w, person, show });
    }
    case "podcast-default": {
      const d = item.data;
      const [w, show] = await Promise.all([wm, photo("show", d.podcast.imageUrl)]);
      return withBg({ wordmark: w, show });
    }
    case "podcast-leaderboard":
    case "podcast-duel": {
      // The duel stands the top two guests against each other; the leaderboard ranks three.
      const d = item.data;
      const top = d.topGuests.slice(0, item.kind === "podcast-duel" ? 2 : 3);
      const [w, show, people] = await Promise.all([wm, photo("show", d.podcast.imageUrl), Promise.all(top.map((t) => photo("people", t.guest.imageUrl)))]);
      return withBg({ wordmark: w, show, people });
    }
    case "podcast-podium": {
      const d = item.data;
      const [w, people] = await Promise.all([wm, Promise.all(d.topGuests.slice(0, 3).map((t) => photo("people", t.guest.imageUrl)))]);
      return withBg({ wordmark: w, people });
    }
    case "podcast-board": {
      // The dark card: the show's artwork IS the hero, pulled as a duotone.
      const d = item.data;
      const [w, show] = await Promise.all([load(WORDMARK.dark).catch(() => null), photo("show", d.podcast.imageUrl)]);
      return withBg({ wordmark: w, show });
    }
    case "podcast-wall": {
      const d = item.data;
      const [w, people] = await Promise.all([wm, Promise.all(d.topGuests.slice(0, WALL_MAX_FACES).map((t) => photo("people", t.guest.imageUrl)))]);
      return withBg({ wordmark: w, people });
    }
    case "podcast-crowd": {
      const d = item.data;
      const [w, show, fans] = await Promise.all([
        wm,
        photo("show", d.podcast.imageUrl),
        Promise.all((d.recentVoters ?? []).slice(0, 5).map((f) => photo("fans", f.imageUrl, f.slug))),
      ]);
      return withBg({ wordmark: w, show, fans });
    }
    case "speaker-default":
    case "speaker-duel": {
      // The duel stands the top two shows against each other; the default lists three.
      const d = item.data;
      const top = d.topShows.slice(0, item.kind === "speaker-duel" ? 2 : 3);
      const [w, person, shows] = await Promise.all([wm, photo("person", d.speaker.imageUrl), Promise.all(top.map((t) => photo("shows", t.show.imageUrl)))]);
      return withBg({ wordmark: w, person, shows });
    }
    case "speaker-tally":
    case "speaker-tally-centred":
    case "speaker-plinth": {
      const d = item.data;
      const [w, person] = await Promise.all([wm, photo("person", d.speaker.imageUrl)]);
      return withBg({ wordmark: w, person });
    }
    case "speaker-rooms": {
      // The rooms are the shows; the speaker is named, not pictured.
      const d = item.data;
      const [w, shows] = await Promise.all([wm, Promise.all(d.topShows.slice(0, 3).map((t) => photo("shows", t.show.imageUrl)))]);
      return withBg({ wordmark: w, shows });
    }
    case "speaker-crowd": {
      const d = item.data;
      const [w, person, fans] = await Promise.all([
        wm,
        photo("person", d.speaker.imageUrl),
        Promise.all((d.recentVoters ?? []).slice(0, 5).map((f) => photo("fans", f.imageUrl, f.slug))),
      ]);
      return withBg({ wordmark: w, person, fans });
    }
    case "nomination-voter": {
      const d = item.data;
      const [person, show, cardArt] = await Promise.all([photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl), img(VOTER_CARD_ART)]);
      return withBg({ wordmark: null, person, show, cardArt });
    }
    case "nomination-boost": {
      // The backer card draws its own near-black ground and the WHITE wordmark whatever the theme.
      const d = item.data;
      const [w, person, show] = await Promise.all([mark("dark"), photo("person", d.guest.imageUrl), photo("show", d.podcast.imageUrl)]);
      return withBg({ wordmark: w, person, show });
    }
    case "episode-moment": {
      const thumb = await photo("thumb", item.data.artworkUrl);
      return withBg({ wordmark: null, thumb });
    }
    case "poll-default":
      return withBg({ wordmark: null });
    case "nomination-catalyst-card": {
      // The card draws its own dark stage and the WHITE wordmark whatever the theme.
      const d = item.data;
      const [w, person, show, catalyst] = await Promise.all([
        mark("dark"),
        photo("person", d.guest.imageUrl),
        photo("show", d.podcast.imageUrl),
        photo("catalyst", d.catalyst?.imageUrl, d.catalyst?.slug),
      ]);
      return withBg({ wordmark: w, person, show, catalyst });
    }
    case "speaker-momentum": {
      const d = item.data;
      const [w, person, shows] = await Promise.all([
        wm,
        photo("person", d.speaker.imageUrl),
        Promise.all(d.topShowsInWindow.slice(0, 3).map((t) => photo("shows", t.show.imageUrl))),
      ]);
      return withBg({ wordmark: w, person, shows });
    }
  }
}

/** One template's draw: the data its kind carries, onto a 1200×630 context, images already loaded. */
type Drawer<K extends CandidateKind> = (
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  data: Extract<CandidateData, { kind: K }>["data"],
  images: CandidateImages,
) => void;

/**
 * THE draw table: one draw function per template. `satisfies` makes a template
 * (a `CandidateKind`, which the registry names) without a draw function a
 * compile error. The server generator and every browser preview draw through it.
 */
export const DRAW = {
  "nomination-default": drawNominationDefault,
  "nomination-milestone": drawNominationMilestone,
  "nomination-voices": drawNominationVoices,
  "nomination-question": drawNominationQuestion,
  "nomination-catalyst": drawNominationCatalyst,
  "nomination-generic": drawNominationGeneric,
  "nomination-invitation": drawNominationInvitation,
  "nomination-confirmed": drawNominationConfirmed,
  "nomination-episode-live": drawNominationEpisode,
  "nomination-video": drawNominationVideo,
  "nomination-journey": drawNominationJourney,
  "nomination-voters": drawNominationVoters,
  "nomination-next-rung": drawNominationNextRung,
  "nomination-to-the-host": drawNominationToTheHost,
  "nomination-first-movers": drawNominationFirstMovers,
  "nomination-rally-poster": drawNominationRallyPoster,
  "nomination-pledge-pot": drawPledgePot,
  "nomination-pledge-milestone": drawPledgeMilestone,
  "nomination-pledge-backers": drawPledgeBackers,
  "nomination-pledge-backer": drawPledgeBacker,
  "nomination-pledge-founding": drawPledgeFounding,
  "nomination-pledge-cause": drawPledgeCause,
  "nomination-pledge-figure": drawPledgeFigure,
  "nomination-pledge-pair": drawPledgePair,
  "podcast-default": drawPodcastDefault,
  "podcast-leaderboard": drawPodcastLeaderboard,
  "podcast-board": drawPodcastBoard,
  "podcast-wall": drawPodcastWall,
  "podcast-duel": drawPodcastDuel,
  "podcast-crowd": drawPodcastCrowd,
  "podcast-podium": drawPodcastPodium,
  "speaker-default": drawSpeakerDefault,
  "speaker-momentum": drawSpeakerMomentum,
  "speaker-tally": drawSpeakerTally,
  "speaker-tally-centred": drawSpeakerTallyCentred,
  "speaker-rooms": drawSpeakerRooms,
  "speaker-duel": drawSpeakerDuel,
  "speaker-crowd": drawSpeakerCrowd,
  "speaker-plinth": drawSpeakerPlinth,
  "nomination-voter": drawNominationVoter,
  "nomination-boost": drawNominationBoost,
  "episode-moment": drawEpisodeMoment,
  "poll-default": drawPoll,
  "nomination-catalyst-card": drawCatalystCard,
} satisfies { [K in CandidateKind]: Drawer<K> };

/** Draw a candidate onto a 2D context with images already loaded (no I/O). */
export function drawCandidate(ctx: CanvasRenderingContext2D, item: CandidateData, theme: CandidateTheme, images: CandidateImages): void {
  (DRAW[item.kind] as Drawer<CandidateKind>)(ctx, paletteFor(theme), item.data, images);
}

/**
 * Render a candidate onto a canvas: sizes it to 1200x630, loads fonts and
 * images, draws. The canvas is left with the finished frame for `toBlob`.
 */
export async function renderCandidate(canvas: HTMLCanvasElement, item: CandidateData, theme: CandidateTheme, opts?: RenderOptions): Promise<void> {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");
  const [, images, ctaConfig] = await Promise.all([
    ensureCandidateFonts(),
    loadCandidateImages(item, theme, opts),
    opts?.ctaConfig !== undefined ? opts.ctaConfig : import("./shared/ctaFetch").then((m) => m.fetchShareCardCta()),
  ]);
  drawCandidate(ctx, withTemplateCta(item, ctaConfig), theme, images);
}

/** A drawn canvas as a JPEG blob, at the product's card quality (the hub composer's handoff). */
export function exportToBlob(canvas: HTMLCanvasElement, quality: number = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/jpeg", quality);
  });
}
