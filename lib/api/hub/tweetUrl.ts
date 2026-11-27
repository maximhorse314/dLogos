/**
 * The tweet id inside a posted-tweet URL.
 *
 * Used by mark-posted, where an admin pastes the link to a tweet the system lost
 * track of. The id is what `milestone_posts.tweet_id` stores and what every later
 * link is rebuilt from, so a wrong one is a permanent dead link on an admin
 * screen — hence a shape check rather than "take the trailing path segment".
 *
 * Deliberately NOT host-checked. x.com, twitter.com, mobile.twitter.com, a
 * vxtwitter mirror and a t.co redirect all get pasted; the id is the same digits
 * in each, and rejecting a host we did not think of would refuse a correct paste.
 * A bare id is accepted for the same reason: it is what an admin copies out of
 * the API response when that is all they have.
 */
export function parseTweetId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  // 15-21 digits: a snowflake id today is 19, and the range leaves room in both
  // directions without accepting a year or a vote count somebody pasted by mistake.
  if (/^\d{15,21}$/.test(raw)) return raw;
  const match = raw.match(/\/status(?:es)?\/(\d{15,21})(?:[/?#]|$)/);
  return match ? match[1] : null;
}
