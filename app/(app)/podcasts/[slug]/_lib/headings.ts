import type { PodcastPageModel } from "./pageModel";

/** The Guest Leaderboard's subtitle: the admin's, else the show's name in it. The section and the
 *  skeleton fit (its line count on a phone) both read it. */
export function nominationsSubtitle(model: Pick<PodcastPageModel, "podcast" | "subtitleFor">): string {
  const name = model.podcast.name;
  return model.subtitleFor("nominations") ?? (name ? `Who fans want to see on ${name}` : "Who fans want to see");
}
