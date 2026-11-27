import { Suspense, type ReactNode } from "react";
import { SITE_URL } from "@/lib/seo";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { offerFromInput } from "@/lib/nominate/journeyPledge";
import { callService } from "@/lib/services/callService";
import { findNominationBySlugs, isNomination, type CatalystNomination, type CatalystPageHead } from "@/services/catalysts";
import {
  CATALYST_INVITE_PARAM,
  CATALYST_NOMINATION_PARAM,
  CATALYST_PREVIEW_CHAMPION,
  CATALYST_PREVIEW_PARAM,
  catalystCardRequest,
  catalystInvitePath,
  catalystNominationParam,
  catalystPath,
  parseCatalystIdentifier,
  parseCatalystNominationParam,
  type CatalystNominationRef,
} from "@/lib/catalysts/paths";
import { catalystReplyDraft, firstNameOf } from "@/lib/catalysts/copy";
import { shareImageUrl } from "@/lib/share-templates/registry";
import { CatalystHero, CatalystPreparing, MoreNominations, Stage, type CatalystMode } from "../_components/CatalystView";
import { CatalystOthersSkeleton } from "../_components/CatalystSkeleton";
import type { ClaimBarProps } from "../_components/islands/ClaimBar";
import type { OutreachBarProps } from "../_components/islands/OutreachBar";
import { loadCatalystHead, loadCatalystOthers, startCatalystReads } from "./loaders";

/**
 * THE CATALYST PAGE'S RENDER, for a visitor (the page) and for a signed-in viewer (the page's viewer
 * hole, `viewerHoles.tsx`): one model (`catalystModel`), so the two cannot drift. The page renders the
 * visitor version from the URL alone, region by region (`_components/regions.tsx`); a viewer who is the
 * catalyst (their own page) or a dLogos admin (outreach, preview, making a card) gets their version
 * from the hole (`renderCatalyst`). No render here reads the request: the identity comes in as
 * `viewer`, read by the hole.
 */

type Query = Record<string, string | string[] | undefined>;

/** What the page is asked for, from its URL: plain values a Server Action can take bound. */
export interface CatalystRequest {
  identifier: string;
  /** On the `?claim` link (which also shows an invite with no post on it). */
  invite: boolean;
  /** The nomination the link names (`nom=<show>/<guest>`), as its param. */
  focusKey: string | null;
  /** The link's post (`&post=`), for an admin making a card: the card then quotes it. */
  post: string | null;
  /** `&preview=champion`: an admin's preview of the page right after championing. */
  preview: boolean;
}

/** The viewer as the hole reads it (the verified identity cookie), or null for the visitor render. */
export interface CatalystViewer {
  profileId: string;
  xHandle: string | null;
  isAdmin: boolean;
}

const POST_PARAM = "post";

export function catalystRequestOf(identifier: string, query: Query): CatalystRequest {
  const focus = parseCatalystNominationParam(query[CATALYST_NOMINATION_PARAM]);
  const post = typeof query[POST_PARAM] === "string" ? (query[POST_PARAM] as string).trim().slice(0, 500) : "";
  return {
    identifier,
    invite: Object.prototype.hasOwnProperty.call(query, CATALYST_INVITE_PARAM),
    focusKey: focus ? catalystNominationParam(focus) : null,
    post: post || null,
    preview: query[CATALYST_PREVIEW_PARAM] === CATALYST_PREVIEW_CHAMPION,
  };
}

/** The head, with both of the page's reads started first (one wave: `startCatalystReads`). */
export function catalystHeadOf(req: CatalystRequest): Promise<CatalystPageHead | null> {
  startCatalystReads(req.identifier, req.invite, req.focusKey);
  return loadCatalystHead(req.identifier, req.invite, req.focusKey);
}

/** The "Also from" list (started with the head). */
export const catalystOthersOf = (req: CatalystRequest) => loadCatalystOthers(req.identifier, req.invite, req.focusKey);

export const nominationRefOf = (n: CatalystNomination): CatalystNominationRef | null =>
  n.podcast.slug && n.nominee.slug ? { podcastSlug: n.podcast.slug, guestSlug: n.nominee.slug } : null;

/** What the page decides from its head and the viewer, synchronously (docs/playbooks/page.md §2). */
export interface CatalystModel {
  mode: CatalystMode;
  bar: ClaimBarProps;
  /** Admins on an invite link only: the reply to post and the link to send. */
  outreach: OutreachBarProps | null;
  /** An admin's preview of the page right after championing: who it is for, and the way back. */
  previewOf: { handle: string; backHref: string } | null;
  /** "Also from <first>". */
  firstName: string;
}

export function catalystModel(req: CatalystRequest, head: CatalystPageHead, viewer: CatalystViewer | null): CatalystModel {
  const { lead, person } = head;
  const isAdmin = viewer?.isAdmin ?? false;
  const handle = person.handle;
  const who = handle ?? person.name;
  const first = firstNameOf(person.name, who);
  const identity = { x_handle: handle, slug: person.slug };
  const path = catalystPath(identity)!;
  const leadRef = nominationRefOf(lead);
  const card = catalystCardRequest(person.slug, leadRef);

  // The cookie's handle is not proof of anything (the claim action checks X); it only
  // decides which words a signed-in visitor sees.
  const viewerIsCatalyst = !!viewer && (viewer.profileId === person.profileId || (!!handle && viewer.xHandle?.toLowerCase() === handle));
  const preview = isAdmin && req.preview;
  const mode: CatalystMode = preview ? "owner" : head.claimed ? (viewerIsCatalyst ? "owner" : "claimed") : req.invite ? "invite" : "public";

  const ref = lead.refCode;
  const withRef = (href: string) => (ref ? `${href}${href.includes("?") ? "&" : "?"}ref=${ref}` : href);
  // The deployment's own site URL, never the Host header (docs/playbooks/page.md §2).
  const origin = SITE_URL;
  const votes = `${lead.voteCount.toLocaleString("en-US")} ${lead.voteCount === 1 ? "vote" : "votes"}`;
  const pairing = `${lead.nominee.name} on ${lead.podcast.name}`;
  const shareText =
    mode === "owner" || mode === "invite"
      ? `${lead.post ? "I asked for" : "I'm backing"} ${pairing}. ${votes} so far. Add yours:`
      : `${pairing}: ${votes}. ${who} ${lead.post ? "asked for it" : "is backing it"}. Add yours:`;
  // The lead's pledge offer, read in the head's statement: the Vote links the step the flow opens.
  const voteHref = withRef(nominateFlowHref({ entry: "quick", podcast: lead.podcast.slug, guest: lead.nominee.slug, returnTo: path, pledgeOffer: offerFromInput(head.voteOffer) }));
  const invitePath = catalystInvitePath(identity, leadRef)!;
  const inviteUrl = `${origin}${invitePath}`;

  return {
    mode,
    firstName: first,
    previewOf: preview ? { handle: who, backHref: invitePath } : null,
    outreach:
      isAdmin && mode === "invite"
        ? {
            handle: who,
            inviteUrl,
            previewHref: `${invitePath}&${CATALYST_PREVIEW_PARAM}=${CATALYST_PREVIEW_CHAMPION}`,
            hasPost: !!lead.post,
            replyDraft: catalystReplyDraft({
              handle: who,
              guestName: lead.nominee.name,
              podcastName: lead.podcast.name,
              voteCount: lead.voteCount,
              votesSinceAsked: lead.post ? lead.votesSinceAsked : null,
              url: inviteUrl,
            }),
          }
        : null,
    bar: {
      mode,
      handle: who,
      firstName: first,
      // The claim claims open invites only; a nomination ops marked without one has nothing to claim.
      canClaimWithX: !preview && !!handle && !!lead.invitedAt && !lead.claimedAt,
      handleHasAccount: person.hasAccount,
      countsToward: !!lead.refCode,
      pagePath: path,
      cardImageUrl: card ? shareImageUrl(card) : null,
      voteHref,
      shareUrl: withRef(`${origin}${path}`),
      shareText,
      catalystId: lead.catalystId,
      preview,
    },
  };
}

/** "Also from": the list read alone (its first name comes from the hero, already in). */
export async function CatalystOthersRegion({ req, firstName }: { req: CatalystRequest; firstName: string }) {
  return <MoreNominations firstName={firstName} rest={await catalystOthersOf(req)} />;
}

/** The "Also from" list nested in the hero, sized by the head's count of it, or nothing. */
export function catalystOthersSlot(req: CatalystRequest, head: CatalystPageHead, firstName: string): ReactNode {
  return head.others > 0 ? (
    <Suspense fallback={<CatalystOthersSkeleton count={head.others} />}>
      <CatalystOthersRegion req={req} firstName={firstName} />
    </Suspense>
  ) : null;
}

/**
 * The page for a signed-in `viewer` (the viewer hole): the stage and the hero from the head read, the
 * "Also from" list nested in it on its own read (both started together: one wave), from the same model
 * as the visitor's regions. Null when there is nothing to show (the hole keeps the visitor's regions,
 * whose gate answers the 404). Only an admin may get a card made for a handle with no invite on the
 * link's nomination (`PrepareCard`).
 */
export async function renderCatalyst(req: CatalystRequest, viewer: CatalystViewer): Promise<ReactNode | null> {
  const { identifier, invite } = req;
  const focus = parseCatalystNominationParam(req.focusKey);
  const head = await catalystHeadOf(req);

  // An admin on an invite link naming a nomination this handle has no invite on (the handle
  // was swapped for someone new), or bringing a post for a card without one: make the card.
  if (invite && focus && viewer.isAdmin) {
    const lead = head?.lead;
    const onFocus = !!lead && isNomination(lead, focus);
    const parsed = parseCatalystIdentifier(identifier);
    if (parsed?.kind === "handle" && (!onFocus || (req.post && !lead?.post))) {
      const { data: nomination } = await callService(findNominationBySlugs, focus);
      if (!nomination) return null;
      return (
        <CatalystPreparing
          handle={parsed.handle}
          podcastId={nomination.podcast.id}
          nomineeProfileId={nomination.nominee.id}
          pairing={`${nomination.nominee.name} on ${nomination.podcast.name}`}
          postUrl={req.post}
          // Only the post is being added to a card they already have: offer the way back to it.
          cardHref={onFocus && head ? catalystInvitePath({ x_handle: head.person.handle, slug: head.person.slug }, focus) : null}
        />
      );
    }
  }
  if (!head) return null;
  const model = catalystModel(req, head, viewer);
  return (
    <Stage>
      <CatalystHero head={head} model={model} others={catalystOthersSlot(req, head, model.firstName)} />
    </Stage>
  );
}
