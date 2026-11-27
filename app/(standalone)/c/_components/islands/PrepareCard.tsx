"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { inviteCatalystAction } from "@/app/_shared/admin/catalystActions";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import s from "../catalyst.module.css";

/**
 * A dLogos admin opened an invite link for a handle that has no invite on this nomination
 * yet: most often an invite link with the handle swapped for someone new. This makes their
 * invite through the same Server Action the hub uses (`inviteCatalystAction`: finds or makes
 * their profile with their X photo, gives them a rally code, captures the invite on the server),
 * then reloads the page into their card.
 *
 * It runs in the browser rather than during the page render because the X lookup can take
 * up to a minute, and a page that writes while it renders would also write for a prefetch.
 * The server only renders this for an admin (the identity cookie); the action checks again.
 * A `post` in the link attaches their post, so the card quotes it.
 *
 * A handle alone needs the X lookup (Apify), which can be down or out of credit. Their post
 * does not: X's own post data carries their name and photo. So when it fails, the screen
 * asks for a link to their post and makes the card from that.
 */
export interface PrepareCardProps {
  /** `@handle` from the address. */
  handle: string;
  podcastId: string;
  nomineeProfileId: string;
  pairing: string;
  postUrl: string | null;
  /** Set when their card already exists and only the post is being added: the way back to it. */
  cardHref?: string | null;
}

export function PrepareCard({ handle, podcastId, nomineeProfileId, pairing, postUrl, cardHref = null }: PrepareCardProps) {
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [post, setPost] = useState(postUrl ?? "");
  const started = useRef(false);

  const run = useCallback(
    async (withPost: string | null) => {
      setFailure(null);
      setBusy(true);
      const result = await inviteCatalystAction(
        await fanAccessToken(),
        { podcast_id: podcastId, nominee_profile_id: nomineeProfileId, handle, ...(withPost ? { post_url: withPost } : {}) },
        "link",
      ).catch(() => null);
      if (result?.success) {
        router.refresh();
        return;
      }
      setFailure(result?.message || "We couldn't make this card. Try again.");
      setBusy(false);
    },
    [handle, nomineeProfileId, podcastId, router],
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run(postUrl);
  }, [run, postUrl]);

  const submitPost = (event: FormEvent) => {
    event.preventDefault();
    const value = post.trim();
    if (value) void run(value);
  };

  return (
    <section className={s.prepare} aria-live="polite">
      <div className={s.prepareCard} aria-hidden>
        <span className={s.prepareFace} />
        <span className={s.prepareLine} />
        <span className={`${s.prepareLine} ${s.prepareLineShort}`} />
      </div>
      {failure ? (
        <>
          <h1 className={s.prepareTitle}>We couldn&apos;t make {handle}&apos;s card</h1>
          <p className={s.prepareBody}>{failure}</p>
          <form className={s.prepareForm} onSubmit={submitPost}>
            <label htmlFor="prepare-post">Link to their post on X</label>
            <input
              id="prepare-post"
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://x.com/handle/status/..."
              value={post}
              onChange={(e) => setPost(e.target.value)}
            />
            <div className={s.prepareActions}>
              <button type="submit" className={s.btn} disabled={busy || !post.trim()}>
                Use this post
              </button>
              <button type="button" className={`${s.btn} ${s.btnQuiet}`} disabled={busy} onClick={() => void run(postUrl)}>
                Try again
              </button>
            </div>
          </form>
          {cardHref && (
            <a className={s.prepareBack} href={cardHref}>
              Back to {handle}&apos;s card
            </a>
          )}
        </>
      ) : (
        <>
          <h1 className={s.prepareTitle}>Making {handle}&apos;s card</h1>
          <p className={s.prepareBody}>
            For {pairing}. {postUrl ? "Reading their post on X" : "Looking them up on X for their name and photo"}. This can take up
            to a minute.
          </p>
        </>
      )}
      <p className={s.prepareNote}>Only dLogos admins see this. The page reloads into their card when it is ready.</p>
    </section>
  );
}
