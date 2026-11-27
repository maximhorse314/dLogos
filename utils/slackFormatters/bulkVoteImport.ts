/**
 * Single summary Slack message for bulk vote imports.
 *
 * STATUS: Scaffolding — no caller yet. Designed for routes that create many
 * `nomination_signatures` per request (e.g. `add-voters`, `external/upload-votes`,
 * future importers). One message per import, top-10 nominees by votes added,
 * "+ N more" footer, optional warnings list. Wire via `lib/notifyBulkVoteImport.ts`.
 */
import {
  context,
  divider,
  fields,
  header,
  link,
  section,
  type SlackBlock,
} from "./primitives";

export type BulkVoteImportSource = "admin" | "external_csv";

export type FormatBulkVoteImportInput = {
  podcast: { name: string; slug: string };
  /** Admin email for source="admin", or a label like "External CSV upload" for external. */
  triggeredBy: string;
  source: BulkVoteImportSource;
  totalVotes: number;
  succeeded: number;
  failed: number;
  /** Top 10 nominees by vote count. Pre-resolved with name (when known). */
  topNominees: Array<{
    x_handle: string;
    name: string | null;
    voteCount: number;
  }>;
  /** Total unique nominees touched in this import (used to render "+ N more"). */
  uniqueNominees: number;
  /** User-visible warnings — e.g. partial tweet-detail fetches. */
  warnings: string[];
  /** App base URL, e.g. process.env.NEXT_PUBLIC_BASE_URL. */
  baseUrl: string;
  /** ISO timestamp of when the import completed. */
  importedAt: string;
};

const TIMEZONE = "America/Los_Angeles";

const HEADER_TEXT = "📥 Bulk vote import completed";

function sourceLabel(source: BulkVoteImportSource): string {
  switch (source) {
    case "admin":
      return "Admin (add-voters)";
    case "external_csv":
      return "External CSV upload";
  }
}

function formatNomineeLine(n: {
  x_handle: string;
  name: string | null;
  voteCount: number;
}): string {
  const handle = n.x_handle.replace(/^@/, "");
  const prefix = n.name ? `${n.name} (${handle})` : `(${handle})`;
  return `• ${prefix} — ${n.voteCount}`;
}

export function formatBulkVoteImport(
  input: FormatBulkVoteImportInput
): { text: string; blocks: SlackBlock[] } {
  const {
    podcast,
    triggeredBy,
    source,
    totalVotes,
    succeeded,
    failed,
    topNominees,
    uniqueNominees,
    warnings,
    baseUrl,
    importedAt,
  } = input;

  const eventTime = new Date(importedAt);
  const formattedDate = eventTime.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: TIMEZONE,
  });
  const formattedTime = eventTime.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIMEZONE,
  });

  const podcastUrl = `${baseUrl}/podcasts/${podcast.slug}`;

  const blocks: SlackBlock[] = [
    header(HEADER_TEXT),
    fields([
      ["Podcast", podcast.name],
      ["Triggered by", triggeredBy],
    ]),
    fields([
      ["Total", String(totalVotes)],
      ["Succeeded", String(succeeded)],
      ["Failed", String(failed)],
    ]),
  ];

  if (topNominees.length > 0) {
    const lines = topNominees.map(formatNomineeLine).join("\n");
    const remaining = uniqueNominees - topNominees.length;
    const moreLine = remaining > 0 ? `\n_+ ${remaining} more_` : "";
    blocks.push(
      section(`*Top nominees by votes added:*\n${lines}${moreLine}`)
    );
  }

  if (warnings.length > 0) {
    blocks.push(
      section(`*⚠️ Warnings:*\n${warnings.map((w) => `• ${w}`).join("\n")}`)
    );
  }

  blocks.push(section(`*Podcast page:*\n${link(podcastUrl, "View Podcast")}`));
  blocks.push(
    context(
      `Source: ${sourceLabel(source)} · ${formattedDate} at ${formattedTime} PST`
    )
  );
  blocks.push(divider());

  return { text: HEADER_TEXT, blocks };
}
