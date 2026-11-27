import type { ViewerHole } from "@/app/_shared/lib/viewer/holes";
import { EPISODE_SAVE_SURFACES, type EpisodeSaveSurface } from "@/app/_shared/lib/episodeSave";
import { EpisodeSaveButtons } from "./EpisodeHero";
import type { EpisodeActionLook } from "./primitives";
import { loadViewerEpisode } from "./reads";

/**
 * The episode hero's viewer slot, for every page that shows the hero (its viewer holes render
 * it): `episode-saves:<episodeId>`, the viewer's favourite and listen-later. Null when the
 * viewer saved neither, so the unsaved default stays. `log` is the page's (`[podcast, episode]`
 * slugs), so the episode page's other viewer reads of the same episode share one query. `read`, when
 * a page passes it, answers the saves from that page's own viewer statement (the episode page's one
 * statement) instead of a read of its own.
 */
export function episodeSavesHole(profileId: string, hole: ViewerHole, log: [string, string], read?: () => Promise<{ favorite: boolean; watchlist: boolean }>) {
  const episodeId = hole.id.split(":")[1];
  const look = hole.args?.look === "icon" ? "icon" : "pill";
  const surface = (EPISODE_SAVE_SURFACES as readonly unknown[]).includes(hole.args?.surface)
    ? (hole.args?.surface as EpisodeSaveSurface)
    : "episode_hero";
  return episodeId ? ViewerEpisodeSaves({ profileId, episodeId, look, surface, log, read }) : null;
}

async function ViewerEpisodeSaves({
  profileId,
  episodeId,
  look,
  surface,
  log,
  read,
}: {
  profileId: string;
  episodeId: string;
  look: EpisodeActionLook;
  surface: EpisodeSaveSurface;
  log: [string, string];
  read?: () => Promise<{ favorite: boolean; watchlist: boolean }>;
}) {
  const { favorite, watchlist } = await (read ? read() : loadViewerEpisode(profileId, episodeId, ...log));
  if (!favorite && !watchlist) return null;
  return <EpisodeSaveButtons episodeId={episodeId} look={look} surface={surface} favorite={favorite} watchlist={watchlist} />;
}
