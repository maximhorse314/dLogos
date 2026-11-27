"use client";

import { useState } from "react";
import { copyText } from "@/utils/clipboard";
import s from "../catalyst.module.css";

/**
 * What a dLogos admin needs on an invite link to send it: the reply to post under the
 * person's post, the link, and how to make the next one (swap the handle in the address).
 * Rendered only for an admin (the server reads the identity cookie); the person it is for
 * never sees it.
 */
export interface OutreachBarProps {
  handle: string;
  inviteUrl: string;
  /** This page as they see it right after championing (`&preview=champion`). */
  previewHref: string;
  replyDraft: string;
  hasPost: boolean;
}

export function OutreachBar({ handle, inviteUrl, previewHref, replyDraft, hasPost }: OutreachBarProps) {
  const [copied, setCopied] = useState<"reply" | "link" | null>(null);
  const [failed, setFailed] = useState(false);

  const copy = async (what: "reply" | "link") => {
    const ok = await copyText(what === "reply" ? replyDraft : inviteUrl);
    setFailed(!ok);
    setCopied(ok ? what : null);
  };

  return (
    <aside className={s.outreach} aria-label="Outreach, admins only">
      <div className={s.outreachHead}>
        <b>Outreach</b>
        <span>admins only</span>
      </div>
      <p className={s.outreachText}>
        {hasPost ? <>Reply under {handle}&apos;s post with:</> : <>Reply to {handle} on X with:</>}
      </p>
      <p className={s.outreachDraft}>{replyDraft}</p>
      <div className={s.outreachActions}>
        <button type="button" onClick={() => void copy("reply")}>
          {copied === "reply" ? "Reply copied" : "Copy reply"}
        </button>
        <button type="button" onClick={() => void copy("link")}>
          {copied === "link" ? "Link copied" : "Copy link"}
        </button>
      </div>
      {failed && <p className={s.outreachText}>Copying was blocked. Select the text above instead.</p>}
      <p className={s.outreachHint}>
        <a href={previewHref}>See what {handle} sees after championing it</a>
      </p>
      <p className={s.outreachHint}>
        Swap the handle in the address bar for someone else&apos;s and their card is made on this nomination.
        {hasPost ? "" : " Add &post= and a link to their post on X so the card quotes it."}
      </p>
    </aside>
  );
}
