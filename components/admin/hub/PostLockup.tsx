// components/admin/hub/PostLockup.tsx
"use client";
import React from "react";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";

/**
 * How a post looks before it goes out. Milestones and the Composer both show one,
 * so the account line lives here once: two lockups drifting apart would show an
 * admin one thing on one tab and another on the next.
 */
export function PostLockup({ text, cardUrl, cardLabel }: { text: string; cardUrl?: string | null; cardLabel?: string }) {
  return (
    <div className={h.postPreview}>
      <span className={h.postAuthor}>
        {HUB_COPY.postAuthor}
        <span className={h.postHandle}>{HUB_COPY.postHandle}</span>
      </span>
      <p className={h.postText}>{text}</p>
      {cardUrl && (
        <div className={h.postCard}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a rendered card, already an object URL or our own bucket */}
          <img src={cardUrl} alt={cardLabel ?? ""} />
        </div>
      )}
    </div>
  );
}
