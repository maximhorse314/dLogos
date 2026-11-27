"use client";

import { SITE_URL } from "@/lib/seo";
import type { Poll } from "@/services/polls";
import { ContextShareDialog } from "@/app/_shared/share/ContextShareDialog";
import { PollShareCard } from "../PollShareCard";

/**
 * A poll's share sheet: the App Router share sheet (`ContextShareDialog`, the
 * `V3ShareModal` copy) with its `poll` context — the only one a poll card
 * opens — and the poll drawn as the preview card. Target
 * `{kind: "content", contentType: "poll"}`, surface `v3_share_modal`, as the
 * modal derives them, so the `share_v1:*` event is unchanged. The link is the
 * CANONICAL permalink.
 *
 * Code-split: `PollCard` imports this only when Share is tapped.
 */
export default function PollShareDialog({ poll, onClose }: { poll: Poll; onClose: () => void }) {
  const url = `${SITE_URL}/polls/${poll.slug}`;
  return (
    <ContextShareDialog
      context={{
        type: "poll",
        question: poll.question,
        subjectName: poll.subject?.name ?? "dLogos",
        roomName: poll.subject?.type === "nomination" ? poll.subject.podcastName : undefined,
        votesCount: poll.votesCount,
        url,
      }}
      pageUrl={url}
      previewNode={<PollShareCard poll={poll} />}
      onClose={onClose}
    />
  );
}
