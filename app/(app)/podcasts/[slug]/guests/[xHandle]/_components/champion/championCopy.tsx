import { ChevronUp, HandHeart, HelpCircle, Image as ImageIcon, MessageSquareText, Quote, Share2, Zap } from "lucide-react";
import type { ChampionActionId } from "@/lib/nomination/championHubLogic";
import type { ShareSpec } from "@/app/_shared/primitives/delegated";
import type { ChampionHubData } from "../../_lib/championHub";

/**
 * The Champion Hub's words and marks, shared by its three App Router surfaces
 * (the section above Supporters and the rail card, both server markup, and the
 * Hub dialog, a client island) — copied from `components/nomination/ChampionHub.tsx`
 * so the three read the same, as the original's do.
 */

export interface ActionCopy {
  title: string;
  why: string;
  doneLabel?: string;
  icon: React.ReactNode;
  tint: string;
}

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

export function actionCopy(id: ChampionActionId, data: ChampionHubData): ActionCopy {
  const first = data.speakerFirstName || data.speakerName;
  switch (id) {
    case "vote":
      return {
        title: `Vote for ${first}`,
        why: "Each vote moves this up the board.",
        doneLabel: data.voterNumber > 0 ? `Voter #${formatCount(data.voterNumber)}` : "Voted",
        icon: <ChevronUp className="h-5 w-5" />,
        tint: "bg-dld-violet/10 text-dld-violet",
      };
    case "share":
      return {
        title: "Share your link",
        why:
          data.viewsFromShares > 0
            ? `Your link has brought ${formatCount(data.viewsFromShares)} ${data.viewsFromShares === 1 ? "visit" : "visits"}.`
            : data.inviteCode
              ? "Votes from your link count for you."
              : // No invite code before a vote, so there is nothing to credit yet.
                "Each share can bring in more votes.",
        icon: <Share2 className="h-5 w-5" />,
        tint: "bg-dld-violet/10 text-dld-violet",
      };
    case "voice":
      return {
        title: "Say why it matters",
        why: "Your reason shows with your vote.",
        doneLabel: "Added",
        icon: <MessageSquareText className="h-5 w-5" />,
        tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "question":
      return {
        title: "Ask a thoughtful question",
        why: "Fans upvote what they want asked.",
        icon: <HelpCircle className="h-5 w-5" />,
        tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "highlight":
      return {
        title: "Submit a post that backs this",
        why: "Tweets and clips show on this page.",
        icon: <Quote className="h-5 w-5" />,
        tint: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "boost":
      return {
        title: "Boost it",
        why: "Put this in front of more people.",
        doneLabel: data.boostCents > 0 ? `Boosted $${Math.round(data.boostCents / 100)}` : "Boosted",
        icon: <Zap className="h-5 w-5" />,
        tint: "bg-sky-500/10 text-[#215D86] dark:text-[#8FCDF0]",
      };
    case "pledge":
      return {
        title: "Pledge to a cause",
        why: "Charged only if the episode happens.",
        icon: <HandHeart className="h-5 w-5" />,
        tint: "bg-dld-gold2/15 text-dld-goldInk",
      };
    case "card":
      return {
        title: "Pick a share card",
        why: "Choose the image your post carries.",
        icon: <ImageIcon className="h-5 w-5" />,
        tint: "bg-dld-violet/10 text-dld-violet",
      };
  }
}

/** Icon tints for the dark section, per act family (the modal's tints are for paper). */
export const DARK_TINT: Record<ChampionActionId, string> = {
  vote: "bg-[#826bff]/20 text-[#c4b8ff]",
  share: "bg-[#826bff]/20 text-[#c4b8ff]",
  card: "bg-[#826bff]/20 text-[#c4b8ff]",
  voice: "bg-emerald-400/15 text-emerald-300",
  question: "bg-emerald-400/15 text-emerald-300",
  highlight: "bg-emerald-400/15 text-emerald-300",
  boost: "bg-sky-400/15 text-sky-300",
  pledge: "bg-[#ffcc5f]/15 text-[#ffcc5f]",
};

export function milestonePct(data: ChampionHubData): number {
  return data.nextMilestone > 0 ? Math.max(4, Math.min(100, Math.round((data.voteCount / data.nextMilestone) * 100))) : 0;
}

/** Every Hub share: the fan's own link, through the chokepoint (`surface: champion_hub`). */
export function championShareSpec(data: ChampionHubData): ShareSpec {
  const podcastName = data.podcast.name || "this podcast";
  const tag = data.nomineeXHandle ? `@${data.nomineeXHandle.replace(/^@/, "")}` : data.speakerName;
  return {
    url: data.shareUrl,
    text: `Help get ${tag} on ${podcastName}. Vote via @dLogosxyz`,
    surface: "champion_hub",
    target: {
      kind: "guest",
      podcastId: data.podcast.id,
      podcastName: data.podcast.name ?? undefined,
      podcastSlug: data.podcast.slug ?? undefined,
      nomineeSlug: data.nomineeSlug,
      nomineeXHandle: data.nomineeXHandle,
      nomineeProfileId: data.nomineeProfileId,
      nomineeName: data.speakerName,
      voteCount: data.voteCount,
      inviteCode: data.inviteCode,
    },
  };
}

/**
 * Where each act goes on this page — the control the page already has for it,
 * never a second door: a link into the nominate flow (`flowHrefs`), a section to
 * scroll to, or the nav's own favourite star. Pledging opens the pledge flow
 * (the Pledges section's own entry) on a page that takes pledges, and has none
 * while it is coming soon.
 */
export type ChampionAct =
  | { kind: "flow"; flow: "quick" | "voice" | "boost" | "pledge" | "rally" }
  | { kind: "scroll"; target: string };

export function actFor(id: ChampionActionId, data: ChampionHubData): ChampionAct | null {
  switch (id) {
    case "vote":
      return { kind: "flow", flow: "quick" };
    case "share":
      return { kind: "flow", flow: "rally" };
    case "voice":
      return { kind: "flow", flow: "voice" };
    case "question":
      return { kind: "scroll", target: "shape" };
    case "highlight":
      return { kind: "scroll", target: "voices" };
    case "boost":
      return data.actionInput.boostAvailable ? { kind: "flow", flow: "boost" } : null;
    case "pledge":
      return data.actionInput.pledgeAvailable ? { kind: "flow", flow: "pledge" } : null;
    case "card":
      return { kind: "scroll", target: "share" };
  }
}

// ── The progress banner's frame (server placeholder + live island) ──────────

/** The banner card's shell, shared by the server placeholder and the live banner so neither jumps. */
export const BANNER_SHELL =
  "relative overflow-hidden rounded-[24px] border border-white/10 bg-[#0d0a18] text-white shadow-[0_24px_80px_-32px_rgba(130,107,255,0.6)]";

export function BannerHairline() {
  return (
    <span
      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ffcc5f] to-[#826bff]"
      aria-hidden="true"
    />
  );
}

/** What the server renders (and the island until it mounts): an empty card of the banner's height. */
/** The banner's least height, the placeholder's: a shorter banner (a voted fan's) keeps the box, so
 *  the page under it never moves when the viewer's banner replaces the placeholder. */
export const BANNER_MIN_H = "min-h-[158px] md:min-h-[93px]";

export function BannerPlaceholder() {
  return (
    <div aria-hidden="true" data-skeleton="banner" className={`${BANNER_SHELL} ${BANNER_MIN_H}`}>
      <BannerHairline />
    </div>
  );
}
