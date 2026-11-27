/**
 * Per-signature Slack message for `nomination_signatures` inserts.
 *
 * STATUS: Scaffolding — production currently uses the legacy
 * `nomination-signatures-slack-notifier` edge function (called by a Postgres
 * trigger). This formatter mirrors that edge function's output exactly so a
 * future cutover from webhook → bot is purely a wiring change.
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

export type FormatNominationSignatureInput = {
  record: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    display_name: string | null;
    is_public: boolean;
    comment: string | null;
    invite_code: string;
    referrer_code: string | null;
    signature_number: number;
    created_at: string;
  };
  podcast: { name: string; slug: string };
  nominee: {
    x_handle: string;
    first_name: string | null;
    last_name: string | null;
  };
  signatureCount: number;
  referrerName: string | null;
  /** App base URL, e.g. process.env.NEXT_PUBLIC_BASE_URL or "https://dlogos.xyz". */
  baseUrl: string;
};

const TIMEZONE = "America/Los_Angeles";

function formatNomineeName(nominee: FormatNominationSignatureInput["nominee"]): string {
  const handleNoAt = nominee.x_handle.replace(/^@/, "");
  const parts: string[] = [];
  if (nominee.first_name || nominee.last_name) {
    parts.push(`${nominee.first_name ?? ""} ${nominee.last_name ?? ""}`.trim());
  }
  parts.push(`(${handleNoAt})`);
  return parts.join(" ");
}

function formatSignerName(record: FormatNominationSignatureInput["record"]): string {
  if (!record.is_public) return "Anonymous";
  const fullName = `${record.first_name} ${record.last_name}`.trim();
  return record.display_name || fullName || "Anonymous";
}

export function formatNominationSignature(
  input: FormatNominationSignatureInput
): { text: string; blocks: SlackBlock[] } {
  const { record, podcast, nominee, signatureCount, referrerName, baseUrl } =
    input;

  const eventTime = new Date(record.created_at);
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

  const isFirstSignature = signatureCount === 1;
  const headerText = isFirstSignature
    ? "🎉 New Nomination Petition Started!"
    : "✍️ New Petition Signature";

  const handleNoAt = nominee.x_handle.replace(/^@/, "");
  const nominationUrl = `${baseUrl}/podcasts/${podcast.slug}/guests/${handleNoAt}`;

  const blocks: SlackBlock[] = [
    header(headerText),
    fields([
      ["Podcast", podcast.name],
      ["Guest Nominee", formatNomineeName(nominee)],
    ]),
    fields([
      ["Signature #", `${record.signature_number} of ${signatureCount}`],
      ["Signed on", `${formattedDate} at ${formattedTime} PST`],
    ]),
    fields([
      ["Signer", formatSignerName(record)],
      ["Email", record.email],
    ]),
  ];

  if (record.referrer_code && referrerName) {
    blocks.push(
      fields([
        ["Referred by", referrerName],
        ["Referral Code", record.referrer_code],
      ])
    );
  }

  if (record.comment?.trim()) {
    blocks.push(section(`*Comment:*\n${record.comment}`));
  }

  blocks.push(
    section(`*Nomination Page:*\n${link(nominationUrl, "View Nomination")}`)
  );
  blocks.push(
    context(`Signature ID: ${record.id} | Invite Code: ${record.invite_code}`)
  );
  blocks.push(divider());

  return { text: headerText, blocks };
}
