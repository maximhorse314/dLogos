import handles from "./pool/spinHandles.json";
import type { SpinLanding } from "./types";

/**
 * Words and small rules for the steps after a yes: pledge, share, summary.
 * Pure, so the rotating copy and the message builder are tested, not eyeballed.
 */

/**
 * The pledge step is switched off for now. With it off, a yes goes say why -> share -> summary,
 * and nothing mentions money: the share presets and the summary chip only speak about a pledge
 * that happened. The step itself (PledgePanel, the machine's `pledge`, the cause picker) is kept
 * whole, so turning this back on is this one line.
 */
export const PLEDGE_STEP_ENABLED = false;

export const PLEDGE_AMOUNTS = [10, 25, 50, 100];
export const DEFAULT_PLEDGE = 25;
export const MAX_PLEDGE = 10000;

/** The line that owns the top of the pledge screen. It rotates while the fan decides. */
export const PLEDGE_HEADLINES = ["Put your money where your mouth is.", "Talk is cheap.", "Back it up.", "Skin in the game."];
export const SHARE_HEADLINES = ["Now make it loud.", "Tell everyone.", "One post moves it.", "LFG!"];
export const SUMMARY_LINES = ["Hosts book what fans back.", "All of it is on the record.", "The machine is still warm."];

/** Stands in for SUMMARY_LINES while a vote failed to save, since those say it is all on the record. */
export function unsavedLine(count: number): string {
  return count === 1 ? "One vote isn't saved yet. Tap it to try again." : `${count} votes aren't saved yet. Tap one to try again.`;
}

const PLEDGE_LABELS = ["Put ${amount} on it", "I'm in for ${amount}", "Back it with ${amount}", "${amount} says it happens"];
const PLEDGED_CHEERS = ["Money down.", "Now it's serious.", "That's conviction.", "LFG!"];

function pick<T>(items: T[], seed: string, salt: number): T {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return items[(h >>> 0) % items.length];
}

export function formatUsd(amount: number): string {
  return `$${new Intl.NumberFormat("en-US").format(Math.round(amount))}`;
}

/** The pledge button's label: same arcade voice as the verdict buttons, with the number in it. */
export function pledgeLabel(landingId: string, amount: number): string {
  return pick(PLEDGE_LABELS, landingId, 1).replace("${amount}", formatUsd(amount));
}

export function pledgedCheer(landingId: string): string {
  return pick(PLEDGED_CHEERS, landingId, 2);
}

/** What a typed amount is worth: whole dollars between 1 and the cap, or nothing. */
export function parsePledge(text: string): number | null {
  const n = Number(text.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  const whole = Math.floor(n);
  return whole >= 1 && whole <= MAX_PLEDGE ? whole : null;
}

/* ── Share ─────────────────────────────────────────────────────────── */

export interface SharePreset {
  key: "comment" | "pledged" | "hype" | "ask" | "direct";
  label: string;
  body: string;
}

/**
 * Ready-made things to say. `fans` counts the fan too. A fan who wrote a why
 * gets it back first ("Your comment"), selected, since their own words beat any
 * template. The pledge line only exists when there is a pledge to talk about.
 *
 * A researched card brings its own three posts, written with the card from
 * what actually happened, and those are the ones offered. The templates below
 * are for cards without them (the hand-written set, and Uncharted pairings).
 */
export function sharePresets(landing: SpinLanding, fans: number, pledged: number | null, comment = ""): SharePreset[] {
  const guest = landing.speaker.name;
  const show = landing.show.name;
  const n = new Intl.NumberFormat("en-US").format(fans);
  const crowd = fans === 1 ? "I'm the first one asking" : `${n} of us want this`;
  const out: SharePreset[] = [];
  const own = comment.trim();
  if (own) out.push({ key: "comment", label: "Your comment", body: own });
  if (pledged) out.push({ key: "pledged", label: "I pledged", body: `I put ${formatUsd(pledged)} behind ${guest} on ${show}. ${crowd}.` });
  const written = landing.card.share;
  out.push(
    { key: "hype", label: "Hype it", body: written?.hype ?? `${guest} on ${show}. ${crowd}. Help make it happen.` },
    { key: "ask", label: "Ask why", body: written?.ask ?? `Why isn't ${guest} on ${show} yet? ${crowd}.` },
    { key: "direct", label: "Call them out", body: written?.direct ?? `${show}: book ${guest}. ${crowd}.` }
  );
  return out;
}

export interface ShareTag {
  /** Who this is, for the chip. */
  label: string;
  /** X handle, no @. */
  handle: string;
}

interface HandleFile {
  speakers: Record<string, { handle: string }>;
  shows: Record<string, { show: { handle: string } | null; host: { name: string; handle: string } | null }>;
}

/**
 * The people worth tagging on a pairing: the guest, the show, the host. ONLY
 * handles that were verified by research are in the file; anyone missing is
 * simply not offered, because a guessed handle tags a stranger. A person the
 * research pipeline added carries the handle on their own dLogos profile
 * (they were matched to that profile by exact name with a real following, or
 * by that very handle), which is the next best thing to the file.
 */
export function tagsFor(landing: SpinLanding): ShareTag[] {
  const file = handles as HandleFile;
  const out: ShareTag[] = [];
  const add = (label: string, handle: string | null | undefined) => {
    const clean = (handle ?? "").replace(/^@/, "").trim();
    if (clean && !out.some((t) => t.handle.toLowerCase() === clean.toLowerCase())) out.push({ label, handle: clean });
  };
  add(landing.speaker.name, file.speakers[landing.speaker.key]?.handle ?? landing.speaker.xHandle);
  const show = file.shows[landing.show.key];
  add(landing.show.name, show?.show?.handle);
  add(show?.host?.name ?? "", show?.host?.handle);
  return out;
}

/** The last line of every post. */
export const SHARE_FOOTER = "Powered by @dlogosxyz";

const token = (handle: string) => `@${handle.replace(/^@/, "")}`;
const tagPattern = (handle: string, flags = "i") =>
  new RegExp(`(^|[^\\w@.])@${handle.replace(/^@/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, flags);
/** A line that is only handles: where tags go. */
const isTagLine = (line: string) => /^\s*@\w+(\s+@\w+)*\s*$/.test(line);

/**
 * The post, exactly as it goes out and as the box shows it: what they say, a blank line, the
 * people they tagged, then the footer. The link is added by the share itself.
 */
export function composeShareMessage(body: string, tagged: string[], spin?: string | null): string {
  const tags = tagged.map(token).join(" ");
  return [body.trim(), "", ...(tags ? [tags] : []), SHARE_FOOTER, ...(spin ? ["", spin] : [])].join("\n");
}

/** Spin's own address, as a post prints it (X links a bare domain). */
export const SPIN_LINK = "dlogos.xyz/spin";

/** The second link in every post, under the footer: an invitation to pull the lever yourself. */
export const SPIN_LINES = [
  `Pick your own: ${SPIN_LINK}`,
  `Spin your own dream episode: ${SPIN_LINK}`,
  `Your turn to pull the lever: ${SPIN_LINK}`,
  `Got a better matchup? ${SPIN_LINK}`,
  `One pull, one pairing, your call: ${SPIN_LINK}`,
];

/** A pairing's Spin line: picked by its id, so the same pairing always reads the same way. */
export function spinLine(landingId: string): string {
  let h = 0;
  for (const ch of landingId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SPIN_LINES[h % SPIN_LINES.length];
}

/** Whether the message tags this handle. Read from the words, so a hand-deleted @ turns its chip off. */
export function isTagged(message: string, handle: string): boolean {
  return tagPattern(handle).test(message);
}

/**
 * Tag or untag in place. A new tag joins the handles line just above the footer (or starts one
 * there); taking one out leaves everything else as the fan wrote it.
 */
export function toggleTag(message: string, handle: string): string {
  const lines = message.split("\n");
  if (isTagged(message, handle)) {
    const out: string[] = [];
    for (const line of lines) {
      if (!tagPattern(handle).test(line)) {
        out.push(line);
        continue;
      }
      const left = line.replace(tagPattern(handle, "gi"), "$1").replace(/[ \t]{2,}/g, " ").trim();
      // A handles line with nothing left goes; any other line keeps what remains.
      if (left || !isTagLine(line)) out.push(left);
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "");
  }
  const footer = lines.map((l) => l.trim()).lastIndexOf(SHARE_FOOTER);
  const before = footer === -1 ? lines.length - 1 : footer - 1;
  if (before >= 0 && isTagLine(lines[before])) {
    lines[before] = `${lines[before].trimEnd()} ${token(handle)}`;
    return lines.join("\n");
  }
  if (footer === -1) return `${message.trimEnd()}\n\n${token(handle)}`;
  lines.splice(footer, 0, token(handle));
  return lines.join("\n");
}

/** The nomination's page. It exists as soon as the pairing has a vote. */
export function nominationHref(landing: SpinLanding): string | null {
  const { speaker, show } = landing;
  return speaker.dlogosSlug && show.dlogosSlug ? `/podcasts/${show.dlogosSlug}/guests/${speaker.dlogosSlug}` : null;
}

/**
 * The nomination's own page, absolute. Sharing comes after the vote, and the vote is
 * what makes the page (a nomination is the votes on a pairing), so every
 * pairing a fan shares has one. Only a pairing missing its ids falls back to
 * the front door.
 */
export function shareUrl(landing: SpinLanding, origin: string = SITE_ORIGIN): string {
  const href = nominationHref(landing);
  return href ? `${origin}${href}` : origin;
}

const SITE_ORIGIN = "https://dlogos.xyz";

/**
 * The site the fan is on. A shared card is uploaded to THIS environment's storage, so the link has to point at
 * this environment's page too (on production it is dlogos.xyz either way).
 */
export function currentOrigin(): string {
  return typeof window !== "undefined" ? window.location.origin : SITE_ORIGIN;
}

/* ── Summary ───────────────────────────────────────────────────────── */

export function summaryHeadline(votes: number): string {
  return votes === 1 ? "You shaped 1 conversation." : `You shaped ${new Intl.NumberFormat("en-US").format(votes)} conversations.`;
}
