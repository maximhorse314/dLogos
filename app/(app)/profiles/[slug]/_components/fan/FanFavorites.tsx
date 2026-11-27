import { Heart, Headphones, PlayCircle, Plus, Star, Users, X, type LucideIcon } from "lucide-react";
import e from "@/app/_shared/styles/explore.module.css";
import s from "../fanProfile.module.css";
import { profileUrl } from "@/lib/seo/profileUrl";
import { withProfileView } from "@/lib/profile/viewOverride";
import { favoriteEpisodeHref, type FavoriteEpisodeRow } from "@/utils/favoriteItems";
import { generateDisplayName } from "@/utils/utils";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { SectionProps } from "../../_lib/sectionTypes";
import { action, dialog } from "../primitives/delegated";
import { PersonMark, ShowArt } from "./marks";
import t from "./toggles.module.css";

/**
 * "<First name>'s favourites" — the server copy of `FanProfileView`'s four
 * quadrants (`FavoriteQuadrant` / `FavoriteRow`, same classes). Each shows three
 * rows; "See all" reveals the rest with a CSS checkbox (`toggles.module.css`)
 * instead of client state. The owner's Episodes quadrant switches Favourites /
 * Watchlist with a radio pair, both lists rendered (the watchlist is the owner's
 * own, read only for them). The lists are content tier (the saved page renders
 * the visitor's version); the owner's version is rendered by the owner hole. The owner's controls — Add (a dialog), remove a
 * nomination, the episode heart / bookmark — are delegated actions.
 *
 * A favourited speaker opens as a speaker (`?v=speaker`) — the row says so.
 * People and nominations are linked by slug only; a row without one isn't linked.
 */

const COLLAPSED = 3;

/** The owner's empty lines, by quadrant (`FAN_QUADRANTS`; the skeleton draws them for the owner too). */
export const OWNER_EMPTY = {
  p: "Follow a show and it shows up here.",
  s: "Follow a speaker and it shows up here.",
  n: "Vote for a guest and the nomination shows up here.",
  e: "Heart an episode and it shows up here.",
} as const;

export async function FanFavorites({ model, owner, watchlist = [] }: SectionProps & { owner: boolean; watchlist?: FavoriteEpisodeRow[] }) {
  const { data } = model;
  const [podcasts, speakers, nominations, episodes] = await Promise.all([
    data.podcastFavorites(),
    data.speakerFavorites(),
    data.nominationFavorites(),
    data.episodeActivity(),
  ]);
  const firstName = model.displayName.split(" ")[0];

  return (
    <section className={e.section}>
      <div className={e.sectionHeadRow}>
        <h2 className={e.sectionTitle}>{firstName}&apos;s favourites</h2>
      </div>

      <div className={s.quadGrid}>
        <Quadrant
          id="podcasts"
          icon={Headphones}
          title="Podcasts"
          rows={podcasts.map((podcast) => (
            <SiteLink key={podcast.id} href={`/podcasts/${podcast.slug}`} className={s.row}>
              <Row art={<ShowArt name={podcast.name} src={podcast.image_url} size={44} />} name={podcast.name} sub="Podcast" />
            </SiteLink>
          ))}
          tools={owner && <AddButton attrs={dialog("add-podcast")} />}
          empty={owner ? OWNER_EMPTY.p : `${firstName} does not follow a show yet.`}
        />

        <Quadrant
          id="speakers"
          icon={Users}
          title="Speakers"
          rows={speakers.map(({ id, speaker }) => {
            const name = generateDisplayName(
              speaker
                ? { first_name: speaker.first_name ?? undefined, last_name: speaker.last_name ?? undefined, x_handle: speaker.x_handle ?? undefined }
                : undefined,
            );
            const key = speaker?.slug;
            const row = (
              <Row art={<PersonMark name={name} imageUrl={speaker?.image_url} size={44} />} name={name} sub={speaker?.bio || "Speaker"} />
            );
            return key ? (
              <SiteLink key={id} href={withProfileView(profileUrl(key), "speaker")} className={s.row}>
                {row}
              </SiteLink>
            ) : (
              <div key={id} className={s.row}>
                {row}
              </div>
            );
          })}
          tools={owner && <AddButton attrs={dialog("add-speaker")} />}
          empty={owner ? OWNER_EMPTY.s : `${firstName} does not follow a speaker yet.`}
        />

        <Quadrant
          id="nominations"
          icon={Star}
          title="Nominations"
          rows={nominations.map((favorite) => {
            const name = favorite.nominee ? generateDisplayName(favorite.nominee) : "Nominee";
            return (
              <LinkedRow
                key={favorite.id}
                href={favorite.podcast?.slug && favorite.nominee?.slug ? `/podcasts/${favorite.podcast.slug}/guests/${favorite.nominee.slug}` : null}
                art={<PersonMark name={name} imageUrl={favorite.nominee?.image_url} size={44} />}
                name={name}
                sub={favorite.podcast?.name ? `on ${favorite.podcast.name}` : "Nomination"}
                action={
                  owner &&
                  favorite.nominee?.slug && (
                    <button
                      type="button"
                      {...action("nomination-favorite-remove", {
                        podcastId: favorite.podcast_id,
                        identifier: favorite.nominee.slug,
                      })}
                      className={s.rowAction}
                      aria-label={`Remove ${name} from favourites`}
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )
                }
              />
            );
          })}
          empty={owner ? OWNER_EMPTY.n : `${firstName} has not voted for a guest yet.`}
        />

        {owner ? (
          <OwnerEpisodes favorites={episodes.favorites} watchlist={watchlist} />
        ) : (
          <Quadrant
            id="episodes"
            icon={PlayCircle}
            title="Episodes"
            rows={episodes.favorites.map((row) => <EpisodeRow key={row.episode.id} row={row} />)}
            empty={`${firstName} has not hearted an episode yet.`}
          />
        )}
      </div>
    </section>
  );
}

// ─── Quadrant ────────────────────────────────────────────────────────────────

/**
 * `FavoriteQuadrant`: a header (icon, title, count, tools, "See all") over the
 * rows. The rows past the first three sit in a `display: contents` wrapper the
 * checkbox reveals, so they lay out as the list's own children.
 */
function Quadrant({
  id,
  icon: Icon,
  title,
  rows,
  tools,
  empty,
  headTools,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  rows: React.ReactNode[];
  tools?: React.ReactNode;
  empty: React.ReactNode;
  /** Replaces the head's title row (the owner's episodes switch builds its own). */
  headTools?: React.ReactNode;
}) {
  const count = rows.length;
  const toggleId = `fav-more-${id}`;
  return (
    <div>
      {count > COLLAPSED && <input id={toggleId} type="checkbox" className={`${t.moreToggle} sr-only`} aria-label={`See all ${title}`} />}
      <div className={s.quadHead}>
        <h3 className={s.quadTitle}>
          <Icon className="w-4 h-4" aria-hidden="true" />
          {title}
          {count > 0 && <span className={s.quadCount}>{count}</span>}
        </h3>
        <div className={s.quadTools}>
          {headTools}
          {tools}
          {count > COLLAPSED && (
            <label htmlFor={toggleId} className={s.quadLink} data-collapse-scroll>
              <span className={t.moreOff}>{`See all ${count}`}</span>
              <span className={t.moreOn}>Show less</span>
            </label>
          )}
        </div>
      </div>

      {count > 0 ? (
        <div className={s.rows}>
          {rows.slice(0, COLLAPSED)}
          {count > COLLAPSED && <div className={t.moreRows}>{rows.slice(COLLAPSED)}</div>}
        </div>
      ) : (
        <p className={s.quadEmpty}>{empty}</p>
      )}
    </div>
  );
}

function Row({ art, name, sub, action: rowAction }: { art: React.ReactNode; name: React.ReactNode; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <>
      {art}
      <div className={s.rowBody}>
        <span className={s.rowName}>{name}</span>
        {sub && <p className={s.rowSub}>{sub}</p>}
      </div>
      {rowAction}
    </>
  );
}

function AddButton({ attrs }: { attrs: Record<string, string> }) {
  return (
    <button type="button" className={s.quadLink} {...attrs}>
      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
      Add
    </button>
  );
}

// ─── Episodes ────────────────────────────────────────────────────────────────

function EpisodeRow({ row, kind }: { row: FavoriteEpisodeRow; kind?: "favorite" | "watchlist" }) {
  return (
    <LinkedRow
      href={favoriteEpisodeHref(row)}
      art={<ShowArt name={row.episode.podcast?.name} src={row.episode.image_url || row.episode.podcast?.image_url} size={44} />}
      name={row.episode.title}
      sub={row.episode.podcast?.name || "Episode"}
      action={kind && <EpisodeSaveToggle episodeId={row.episode.id} kind={kind} />}
    />
  );
}

/**
 * A favourite that links somewhere. With an owner control the row is a
 * `[data-row]` box whose link covers the mark and text, and the control sits
 * beside it — never a button inside a link (a soft `<Link>` navigates before the
 * page's click host can cancel it). `PageEffects` follows the link for a click
 * anywhere else on the row, as the original's whole-row link did.
 */
function LinkedRow({
  href,
  art,
  name,
  sub,
  action: control,
}: {
  href: string | null;
  art: React.ReactNode;
  name: React.ReactNode;
  sub?: React.ReactNode;
  action?: React.ReactNode;
}) {
  if (!href) {
    return (
      <div className={s.row}>
        <Row art={art} name={name} sub={sub} action={control} />
      </div>
    );
  }
  if (!control) {
    return (
      <SiteLink href={href} className={s.row}>
        <Row art={art} name={name} sub={sub} />
      </SiteLink>
    );
  }
  return (
    <div data-row className={`${s.row} cursor-pointer`}>
      <SiteLink href={href} data-row-link className="flex min-w-0 flex-1 items-start gap-3">
        <Row art={art} name={name} sub={sub} />
      </SiteLink>
      {control}
    </div>
  );
}

/**
 * The owner's `EpisodeSaveButton` on a shelf row: the episode is on this list,
 * so the control removes it (a heart for favourites, "Listen later" for the
 * watchlist). A delegated action; the row's link is not followed.
 */
function EpisodeSaveToggle({ episodeId, kind }: { episodeId: string; kind: "favorite" | "watchlist" }) {
  return (
    <button
      type="button"
      {...action("episode-save", { episodeId, kind, saved: "true" })}
      className="flex-shrink-0 inline-flex items-center justify-center rounded-full p-1.5 text-rose-500 transition-colors hover:bg-rose-500/10 data-[pending=true]:opacity-50"
      aria-label={kind === "favorite" ? "Remove from favourites" : "Remove from Listen later"}
      title={kind === "favorite" ? "Remove from favourites" : "Remove from Listen later"}
    >
      {kind === "favorite" ? <Heart className="h-4 w-4" fill="currentColor" /> : <PlayCircle className="h-4 w-4" />}
    </button>
  );
}

/**
 * The owner's Episodes quadrant: a Favourites / Watchlist switch (a radio pair,
 * favourites first), each list with its own "See all". The switch's two
 * segments are drawn in both states and the radios pick which shows.
 */
function OwnerEpisodes({ favorites, watchlist }: { favorites: FavoriteEpisodeRow[]; watchlist: FavoriteEpisodeRow[] }) {
  const seg = (on: boolean, label: string, forId: string) => (
    <label htmlFor={forId} className={on ? `${s.miniSegBtn} ${s.miniSegOn}` : s.miniSegBtn}>
      {label}
    </label>
  );
  const switchFor = (active: "favorites" | "watchlist") => (
    <div className={s.miniSeg} role="group" aria-label="Episode list">
      {seg(active === "favorites", "Favourites", "fav-eps-favorites")}
      {seg(active === "watchlist", "Watchlist", "fav-eps-watchlist")}
    </div>
  );
  return (
    <div>
      <input id="fav-eps-favorites" type="radio" name="fav-eps" defaultChecked className="sr-only" aria-label="Favourite episodes" />
      <input id="fav-eps-watchlist" type="radio" name="fav-eps" className={`${t.segWatch} sr-only`} aria-label="Watchlist" />
      <div className={t.segOff}>
        <Quadrant
          id="episodes"
          icon={PlayCircle}
          title="Episodes"
          headTools={switchFor("favorites")}
          rows={favorites.map((row) => <EpisodeRow key={row.episode.id} row={row} kind="favorite" />)}
          empty={OWNER_EMPTY.e}
        />
      </div>
      <div className={t.segOn}>
        <Quadrant
          id="episodes-watchlist"
          icon={PlayCircle}
          title="Episodes"
          headTools={switchFor("watchlist")}
          rows={watchlist.map((row) => <EpisodeRow key={row.episode.id} row={row} kind="watchlist" />)}
          empty={"Nothing saved for later yet. Tap “Listen later” on any episode."}
        />
      </div>
    </div>
  );
}
