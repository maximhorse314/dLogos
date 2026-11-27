import type { Db } from "@/db/client";
import { runBundle } from "@/db/bundle";
import { toViewerEpisodeState, viewerEpisodeColumn, viewerFavoriteEpisodesQuery, viewerLikedCommentsQuery } from "./pageColumns";
import type { ViewerEpisodeState } from "./types";

/**
 * THE VIEWER'S OWN STATE ON EPISODES: never shared, never cached. `profileId` is the verified
 * viewer (the identity cookie); signed out reads nothing. The rules are `pageColumns.ts`' builders
 * (the episode page reads them all in one statement, `getEpisodeViewer`).
 */

const SIGNED_OUT: ViewerEpisodeState = { favorite: false, watchlist: false, myRating: null, me: null };

/** The viewer's saves on one episode, their rating of it and their avatar (the composer). */
export async function getViewerEpisode(db: Db, { profileId, episodeId }: { profileId: string | null; episodeId: string }): Promise<ViewerEpisodeState> {
  if (!profileId) return SIGNED_OUT;
  const row = await runBundle(db, { state: viewerEpisodeColumn(db, profileId, episodeId) });
  return toViewerEpisodeState(row.state as Parameters<typeof toViewerEpisodeState>[0]);
}

/** Which of these episodes the viewer has favorited (the carousel's hearts). */
export async function listViewerFavoriteEpisodes(db: Db, { profileId, episodeIds }: { profileId: string | null; episodeIds: string[] }): Promise<string[]> {
  if (!profileId || episodeIds.length === 0) return [];
  const rows = await viewerFavoriteEpisodesQuery(db, profileId, episodeIds);
  return (rows as Array<{ episodeId: string }>).map((r) => r.episodeId);
}

/** Which of these comments the viewer has liked (the discussion's filled hearts). */
export async function listViewerLikedComments(db: Db, { profileId, commentIds }: { profileId: string | null; commentIds: string[] }): Promise<string[]> {
  if (!profileId || commentIds.length === 0) return [];
  const rows = await viewerLikedCommentsQuery(db, profileId, commentIds);
  return (rows as Array<{ commentId: string }>).map((r) => r.commentId);
}
