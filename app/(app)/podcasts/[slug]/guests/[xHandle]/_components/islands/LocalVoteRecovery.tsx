"use client";

import { useEffect, useState } from "react";
import type { LocalVoteHints } from "../../_lib/viewerRecoveryActions";

/**
 * Wraps the UNVOTED sign card (and the mobile sticky Vote button) when the
 * server found no vote for this request. A fan who voted in this browser
 * without a login cookie is only known to localStorage — the keys the Pages
 * route reads. If any are there, the server is asked for the voted version;
 * otherwise nothing happens (no request, the server markup stays).
 */
export function LocalVoteRecovery({
  storageKeys,
  action,
  children,
}: {
  /** `nomination_signature_<podcastId>_<handle>` / `nomination_invite_code_…` candidates. */
  storageKeys: { signature: string[]; inviteCode: string[] };
  action: (hints: LocalVoteHints) => Promise<React.ReactNode>;
  children: React.ReactNode;
}) {
  const [voted, setVoted] = useState<React.ReactNode>(null);

  useEffect(() => {
    const hints: LocalVoteHints = {};
    try {
      for (const key of storageKeys.signature) {
        const id = JSON.parse(localStorage.getItem(key) ?? "null")?.id;
        if (typeof id === "string") hints.signatureId = id;
      }
      for (const key of storageKeys.inviteCode) {
        const code = localStorage.getItem(key);
        if (code) hints.inviteCode = code;
      }
      const email = JSON.parse(localStorage.getItem("userInfo") ?? "null")?.email;
      if (typeof email === "string") hints.email = email;
    } catch {
      // Storage unavailable or malformed — keep the unvoted card.
    }
    if (!hints.signatureId && !hints.inviteCode && !hints.email) return;
    let live = true;
    action(hints).then(
      (node) => live && node && setVoted(node),
      (error) => console.error("[nomination] vote recovery failed", error),
    );
    return () => {
      live = false;
    };
  }, [storageKeys, action]);

  return <>{voted ?? children}</>;
}
