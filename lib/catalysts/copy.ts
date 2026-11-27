/**
 * Words the catalyst feature writes outside the page: the reply ops post under the
 * person's own post. Follows docs/german-copy.md: facts carry it, no exclamation marks,
 * no em dashes, numbers as numerals.
 */

export interface ReplyDraftInput {
  /** `@handle` of the person we are replying to. */
  handle: string;
  guestName: string;
  podcastName: string;
  /** Every vote on the nomination. */
  voteCount: number;
  /**
   * Votes cast on or after the date of their post, or null with no post on the invite: then
   * the reply cannot say they asked, and speaks to the votes instead.
   */
  votesSinceAsked: number | null;
  /** The person's invite link. */
  url: string;
}

const n = (count: number) => count.toLocaleString("en-US");

export function catalystReplyDraft({ handle, guestName, podcastName, voteCount, votesSinceAsked, url }: ReplyDraftInput): string {
  if (votesSinceAsked === null) {
    // No post of theirs on file: we cannot say they asked for it.
    const people = voteCount === 1 ? "1 person wants" : `${n(voteCount)} people want`;
    return `${handle} ${people} ${guestName} on ${podcastName}. Champion it: ${url}`;
  }
  const parts = [`${handle} you asked for ${guestName} on ${podcastName}.`];
  if (votesSinceAsked === 1) parts.push("1 person has voted for it since.");
  else if (votesSinceAsked > 1) parts.push(`${n(votesSinceAsked)} people have voted for it since.`);
  parts.push(`It has your name on it: ${url}`);
  return parts.join(" ");
}

/** "Maya Chen" -> "Maya"; no name -> the handle. */
export function firstNameOf(name: string | null | undefined, handle: string | null | undefined): string {
  const first = name?.trim().split(/\s+/)[0];
  return first || handle || "";
}
