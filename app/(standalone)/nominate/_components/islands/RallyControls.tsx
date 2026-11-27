"use client";

import { createContext, useContext, useMemo, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { useShare, type SharePlatform } from "@/hooks/useShare";
import type { Podcast } from "@/interfaces/podcast";
import type { ToneType, VoteResult } from "@/lib/share/shareTypes";
import { TONES } from "@/lib/share/tones";
import { generateShareMessage } from "@/lib/share/shareMessageUtils";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { useNextStepPrefetch } from "@/app/_shared/primitives/nextStepPrefetch";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { withInviteRef, type Payoff } from "@/lib/nominate/logic";
import {
  initialSlideIndex,
  offersAmountToggle,
  shareCardSlides,
  shareSlideAlt,
  slideRequest,
  type BackingFacts,
  type NominationCustomCard,
  type ShareSlide as RallySlide,
} from "@/lib/nominate/shareCard";
import { taggableCatalysts, withCatalystTags, type CatalystPair, type LiveShow, type LiveSpeaker, type TagCatalyst } from "@/lib/nominate/liveData";
import { withPledgeShareTags } from "@/lib/nominate/pledgeShareTags";
import { nominationShareUrl } from "@/lib/nominate/shareUrl";
import { withCardParam } from "@/lib/nominate/backerShare";
import type { ShareImageRef } from "@/lib/share-templates/registry";
import type { ShareSlide, ShownSlide } from "@/app/_shared/share/ShareImageCarousel";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { pairCatalystRef, useCatalystResearch, useCatalystsAt } from "@/app/_shared/share/useCatalystResearch";
import { PublishStepData, useStepData } from "./StepData";
import { noteFlowWrite, onExitClick } from "./flowExit";
import { pendingProps } from "../pulses";
import s from "../nominate.module.css";

/*
 * STEP THREE, RALLY: THE FRAME'S CONTROLS (docs/routes/nominate.md, "Card steps: a static frame").
 *
 * The frame (`frames/RallyFrame.tsx`) is static; its data arrives once per step (`RallyData`,
 * `useStepData`). `RallyControls` holds the step's whole state over the frame's markup: the
 * message (derived, or the fan's edit), the tone, the amount choice, the card on screen, the
 * catalysts to tag, and the ONE `useShare` binding (hooks/useShare, the app's share chokepoint: it
 * performs the share and fires the analytics together). Its parts read it through `useRally()`,
 * which is null until the data is there: each part pulses in its own place meanwhile.
 *
 * Here, eager (the step's main chunk): the textarea, the tone chips, Share on X (the step's
 * primary), Back and the quiet exit. Lazy (`rallyLazy.tsx`): the card deck, the amount choice, the
 * catalyst row, the platform buttons.
 *
 * The share target is a `content` share rather than a `guest` one on purpose. A guest share writes
 * a durable nomination_shares row, and most pairings a fan can build on this stage have no
 * nomination to write against.
 */

export type RallyVariant = "after-vote" | "share" | "after-pledge" | "after-boost";
type RallyMoney = { amountCents: number; organizationName: string | null; organizationLogoUrl: string | null };

/** What Rally's controls need, read on the server (`frames/rallyData.tsx`); signed in, the viewer part's. */
export type RallyData = {
  speaker: LiveSpeaker;
  show: LiveShow;
  /** The pair's live status as the payoff: `votes` is read after the vote was written, so it already holds it. */
  payoff: Payoff;
  /**
   * "after-vote" is the journey's step three. "share" is the rally entry over an existing
   * nomination, where no vote happened in this session. "after-pledge" / "after-boost": money
   * moved in this flow (its confirmed row, the fan's own).
   */
  variant: RallyVariant;
  /** `rallyCopyFor(variant, pledge, boost)`: the headings and what the step may claim, keyed on whether the money EXISTS. */
  copy: { title: string; lead: string; claimsPledge: boolean; claimsBoost: boolean };
  /** A CONFIRMED pledge, read from its row on the server, never the amount picked. */
  pledge: RallyMoney | null;
  /**
   * The viewer's OWN standing pledge on this nomination (`loadViewerPledge`), for a deck opened
   * without the post-payment hand-off. It earns the pledge CARDS and nothing else: the copy and the
   * share verb stay keyed on `pledge` through `copy`.
   */
  standingPledge: RallyMoney | null;
  /** A PAID boost, from the server's row, gated through `copy.claimsBoost` exactly as the pledge is. */
  boost: { amountCents: number } | null;
  /** The backer as listed publicly ("Jane D."), or null: no name on the card, never "Anonymous". */
  backerName: string | null;
  /** The backer's own photo for the pledge cause card; null draws initials. */
  backerImageUrl: string | null;
  /** The sharer's own position on the board: adds the "Voter #N" card (it does not decide which card opens). */
  voterNumber: number | null;
  /** Which card the deck opens on, by slide id (`initialSlideIndex` falls back to the lead card). */
  initialCardId: string | null;
  /** The sharer's signature.invite_code, carried into the link as ?ref=. */
  inviteCode: string | null;
  /** The nomination's key catalysts, as tag pills (empty for most pairs). */
  catalysts: TagCatalyst[];
  /** The row's + (`AddCatalystGate`, a server slot from the viewer part), or null. */
  addCatalyst: ReactNode;
  /** The nomination's own admin-uploaded cards, added to the deck right behind the default tone. */
  customCards: NominationCustomCard[];
  /** The fan's own reason from Shape, blended into the opening line (`generateShareMessage`'s `comment`). */
  comment: string | null;
  /** What the quiet exit reads ("Share later", "View nomination" or "Done"). */
  deferLabel: string;
  /** Null hides Back (a rally entry has nothing behind it; no way back into a payment form). */
  backHref: string | null;
  doneHref: string;
};

/**
 * Publishes the signed-out data only to a visitor the shell knows is signed out: a hinted
 * signed-in fan waits for the viewer part's data (`ViewerSwap` in `RallyFacts`), never sees this.
 */
export function PublishRallySignedOut({ data }: { data: RallyData }) {
  const { status } = useViewer();
  return status === "out" ? <PublishStepData data={data} /> : null;
}

export type Rally = {
  data: RallyData;
  /** The message shared: the fan's edit, else the one derived from the tone, money and tags. */
  message: string;
  /** null clears the edit, so a tone change or a tag takes effect. */
  setMessage: (next: string | null) => void;
  tone: ToneType;
  setTone: (tone: ToneType) => void;
  backing: BackingFacts;
  includeAmount: boolean;
  setIncludeAmount: (next: boolean) => void;
  /** The deck's slides (registry images and uploaded cards) and the card on screen. */
  slides: ShareSlide[];
  cardIndex: number;
  onShown: (shown: ShownSlide) => void;
  catalysts: TagCatalyst[];
  catalystsResearching: boolean;
  catalystPair: CatalystPair | null;
  taggedIds: ReadonlySet<string>;
  pendingIds: ReadonlySet<string>;
  removableIds: ReadonlySet<string>;
  toggleCatalyst: (id: string) => void;
  addCatalystByHandle: (handle: string) => void;
  removeAddedCatalyst: (id: string) => void;
  /** Every share records how many catalysts it tagged (share_v1:* property; no new event). */
  share: (platform: SharePlatform) => void;
  copied: boolean;
  canNativeShare: boolean;
};

const RallyContext = createContext<Rally | null>(null);

/** The tone chips' state: it needs no data, so the chips work from first paint. */
const RallyToneContext = createContext<{ tone: ToneType; pick: (tone: ToneType) => void } | null>(null);

/** The step's state, or null until its data is published (the parts pulse meanwhile). */
export function useRally(): Rally | null {
  return useContext(RallyContext);
}

const NO_CATALYSTS: TagCatalyst[] = [];

export function RallyControls({ children }: { children: ReactNode }) {
  const data = useStepData<RallyData>();
  const speaker = data?.speaker ?? null;
  const show = data?.show ?? null;

  // Every share action goes through the ONE useShare binding below, so this url is the only
  // place the destination is decided. ?ref= carries the sharer's invite code (withInviteRef).
  const baseUrl = useMemo(() => {
    if (typeof window === "undefined" || !data) return "";
    return withInviteRef(nominationShareUrl(data.payoff, data.speaker, data.show, window.location.origin), data.inviteCode);
  }, [data]);

  /*
   * TWO SEPARATE CONTROLS, per review. The tone chips change the TEXT COPY only, and the card
   * image has its own left/right arrows (the split the production engage modal makes).
   */
  const [tone, setTone] = useState<ToneType>("casual");
  // The fan's edit, or null while the derived message stands.
  const [edit, setMessage] = useState<string | null>(null);

  /*
   * THE HONESTY GATE, in one place, feeding BOTH the card and the text: `copy.claimsPledge` is
   * the decision that governs the headings and the share verb (false for every variant that did
   * not produce a pledge, and for a zero). The one other door is `standingPledge`, the viewer's
   * confirmed pledge read on the server: it feeds the cards AND the message (Ankit, 2026-10-23:
   * a backer back on the step shares their pledge, not their bare vote); the headings keep
   * reading `claimsPledge`.
   */
  const claimsPledge = data?.copy.claimsPledge ?? false;
  const claimsBoost = data?.copy.claimsBoost ?? false;
  const cardPledge = data ? (claimsPledge && data.pledge ? data.pledge : data.standingPledge) : null;
  const backing: BackingFacts = useMemo(
    () => ({
      pledgeAmountCents: cardPledge ? cardPledge.amountCents : null,
      boostAmountCents: claimsBoost && data?.boost ? data.boost.amountCents : null,
      backerName: data?.backerName ?? null,
      backerImageUrl: data?.backerImageUrl ?? null,
      // The cause rides with the pledge claim.
      beneficiary: cardPledge?.organizationName ? { name: cardPledge.organizationName, logoUrl: cardPledge.organizationLogoUrl ?? null } : null,
    }),
    [cardPledge, claimsBoost, data],
  );

  // Default ON: a fan who just pledged is looking at a card that already names their amount.
  const [includeAmount, setIncludeAmountState] = useState(true);

  // Which catalysts the fan chose to tag. Default NONE: @-mentioning real people is the fan's call, pill by pill.
  const [taggedIds, setTaggedIds] = useState<ReadonlySet<string>>(() => new Set());

  // Reaching this step asks the server to research the pairing's catalysts; while a run is going
  // they are re-read so pills appear in place (architecture-catalyst-research.md).
  const researchStartedAt = useCatalystResearch(speaker, show, data !== null);
  const catalystPair = pairCatalystRef(speaker, show);
  const { catalysts: listedCatalysts, researching } = useCatalystsAt(catalystPair, researchStartedAt, data?.catalysts ?? NO_CATALYSTS);

  /*
   * Catalysts added here with the row's + (only for the roles `AddCatalystGate` allows): first in
   * the row, tagged. The pill shows at once and is rolled back with the server's sentence when X or
   * the grant says no. The ones this add put on the list carry a ×, removed the same way.
   */
  const [rowEdits, setRowEdits] = useState<RowEdits>({ added: [], mine: new Set(), removed: new Set() });
  const [shownEdits, showEdit] = useOptimistic<RowEdits, RowEdit>(rowEdits, applyRowEdit);
  const [, startRowEdit] = useTransition();
  const pendingIds = new Set(shownEdits.added.filter((c) => !rowEdits.added.includes(c)).map((c) => c.id));
  const catalysts = [...shownEdits.added, ...listedCatalysts.filter((c) => !shownEdits.added.some((a) => a.id === c.id || a.handle === c.handle))].filter(
    (c) => !shownEdits.removed.has(c.id),
  );
  const shownTagged: ReadonlySet<string> = new Set([...Array.from(taggedIds), ...Array.from(pendingIds)]);
  // Catalyst order, not toggle order, so the tags read in the section's own ranking.
  const taggedHandles = catalysts.filter((c) => shownTagged.has(c.id)).map((c) => c.handle);

  /*
   * The pairing's page, by slugs, and the signed-in fan's profile slug: every slide but an uploaded
   * one is a registry image at a deterministic address. A fan's own cards are keyed by their
   * profile slug and drawn only for them, so without one (signed out) they are not offered.
   */
  const pageRef: ShareImageRef<"nomination"> | null = show?.slug && speaker?.slug ? { page: "nomination", ids: { podcast: show.slug, person: speaker.slug } } : null;
  const fanSlug = useViewer().viewer?.display.slug ?? null;
  const deckSlides = (amount: boolean): RallySlide[] =>
    data
      ? shareCardSlides(backing, amount, data.voterNumber, data.customCards).filter((sl) => sl.kind === "custom" || slideRequest(sl, pageRef, fanSlug, "light") !== null)
      : [];
  const deck = deckSlides(includeAmount);
  /*
   * Seeded ONCE, from the entry that opened the step (null until the fan or the deck moves it):
   * moving it in an effect would pull the card out from under a fan who had already paged away.
   */
  const [movedTo, setCardIndex] = useState<number | null>(null);
  const cardIndex = movedTo ?? initialSlideIndex(deck, data?.initialCardId ?? null);

  // The count is the nomination's own, read after the vote was written (`RallyData.payoff`).
  const shownCount = data?.payoff.votes ?? 0;

  // Production's own copy, verbatim, via the same generator the engage modal calls.
  const generated = useMemo(() => {
    if (!data) return "";
    const { speaker: sp, show: sh, boost, comment } = data;
    const voteResult: VoteResult = {
      nominee: {
        id: sp.key,
        // The full name: an X-less speaker reads as their name, never as "this guest".
        first_name: sp.name,
        x_handle: sp.handle ? `@${sp.handle}` : "",
        image_url: sp.imageUrl || undefined,
      },
      votesCount: shownCount,
      // "voted and boosted" only from a boost that landed, through the same gate as the card.
      boostedAmountCents: claimsBoost && boost ? boost.amountCents : 0,
      // The verb switch (S5), from the same pledge as the cards: this flow's own, or the standing one.
      ...(cardPledge ? { pledgedAmountCents: cardPledge.amountCents } : {}),
    };
    const base = generateShareMessage({
      tone,
      podcast: { name: sh.name } as Podcast,
      voteResult,
      includeVoterCount: false,
      includeTopic: false,
      includeQuestion: false,
      /*
       * The pledge, through the generator's own snippet, gated on the pledge the cards draw AND
       * the fan's "Include the amount". The verb survives the toggle on purpose: turning the
       * amount off drops the figure and keeps the fact.
       */
      includePledge: !!cardPledge && includeAmount,
      ...(cardPledge && includeAmount ? { pledgeAmountCents: cardPledge.amountCents } : {}),
      ...(cardPledge?.organizationName ? { pledgeOrganizationName: cardPledge.organizationName } : {}),
      // The comment the fan just wrote, folded into the opening line rather than replacing the message.
      comment,
    });
    // The toggled catalysts ride the DERIVED message ("cc @a @b", before the footer); a pledge
    // message also tags the speaker's causes, when they have some (`pledgeShareTags`).
    return withCatalystTags(base, cardPledge ? withPledgeShareTags(taggedHandles, sp.handle) : taggedHandles);
  }, [data, tone, shownCount, cardPledge, claimsBoost, includeAmount, taggedHandles]);

  // The EDITED message is what gets shared.
  const message = edit ?? generated;

  const addCatalystByHandle = (handle: string) =>
    startRowEdit(async () => {
      showEdit({ kind: "add", catalyst: { id: `pending:${handle}`, name: handle, handle, imageUrl: "", bio: "", followers: null, descriptor: "", reason: "", profileSlug: "" } });
      setMessage(null);
      const { fanAccessToken } = await import("@/app/_shared/lib/fanAccessToken");
      const token = await fanAccessToken();
      const { addCatalystAction } = await import("@/app/_shared/share/catalystActions");
      const reply = catalystPair && token ? await addCatalystAction(token, { ...catalystPair, handle }).catch(() => null) : null;
      const { toast } = await import("sonner");
      if (!reply?.success) {
        toast.error(reply?.message ?? "Couldn't add them. Please try again.");
        return;
      }
      noteFlowWrite();
      const added = reply.data.catalyst ? taggableCatalysts([reply.data.catalyst])[0] : undefined;
      if (added) {
        setRowEdits((edits) => applyRowEdit(edits, { kind: "add", catalyst: added, mine: reply.data.added }));
        setTaggedIds((prev) => new Set(prev).add(added.id));
      }
      toast.success(reply.message ?? `Added @${handle}.`);
    });

  const removeAddedCatalyst = (id: string) =>
    startRowEdit(async () => {
      showEdit({ kind: "remove", id });
      setMessage(null);
      const { fanAccessToken } = await import("@/app/_shared/lib/fanAccessToken");
      const token = await fanAccessToken();
      const { removeAddedCatalystAction } = await import("@/app/_shared/share/catalystActions");
      const reply = catalystPair && token ? await removeAddedCatalystAction(token, { podcastId: catalystPair.podcastId, catalystId: id }).catch(() => null) : null;
      const { toast } = await import("sonner");
      if (!reply?.success) {
        toast.error(reply?.message ?? "Couldn't remove them. Please try again.");
        return;
      }
      noteFlowWrite();
      setRowEdits((edits) => applyRowEdit(edits, { kind: "remove", id }));
      setTaggedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      toast.success(reply.message ?? "Removed.");
    });

  const toggleCatalyst = (id: string) => {
    setTaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    // Same contract as the tone chips: clear the edit so the derived message (now with or without the tag) shows.
    setMessage(null);
  };

  /*
   * Turning the amount off withdraws the two amount-led pledge templates. A fan looking at one of
   * them is moved to the pledge card that remains rather than dropped back to the deck's first
   * slide (or to it when none remains: a pledge whose cause is unknown has no cause card).
   */
  const setIncludeAmount = (next: boolean) => {
    setIncludeAmountState(next);
    const current = deck[cardIndex];
    if (!current || current.kind !== "pledge") return;
    const after = deckSlides(next);
    const same = after.findIndex((sl) => sl.id === current.id);
    setCardIndex(same >= 0 ? same : Math.max(0, after.findIndex((sl) => sl.kind === "pledge")));
  };

  /*
   * THE CARD AND THE LINK. The deck is the one share carousel; a slide whose image is missing is
   * drawn on the server and polled into place. The link names the slide on screen (`?t=`, in the
   * look on screen; an uploaded card its `c{slot}`) only once its image exists.
   */
  const fileOf = (id: string) => `dlogos-${show?.slug ?? "card"}-${id}.jpg`;
  const slides: ShareSlide[] = deck.map((sl) =>
    sl.kind === "custom"
      ? { key: sl.id, src: sl.imageUrl, token: `c${sl.slot}`, alt: shareSlideAlt(sl), filename: fileOf(sl.id) }
      : { key: sl.id, request: slideRequest(sl, pageRef, fanSlug, "light") ?? undefined, alt: shareSlideAlt(sl), filename: fileOf(sl.id) },
  );
  const [shown, setShown] = useState<ShownSlide | null>(null);
  const onShown = (next: ShownSlide) => {
    setShown(next);
    setCardIndex(next.index);
  };
  const url = withCardParam(baseUrl, shown?.ready && shown.index === cardIndex ? shown.token : null);

  // No trailing period, matching the payoff headline.
  const title = data ? `${data.speaker.name} on ${data.show.name}` : "";
  const { share, copied, canNativeShare } = useShare({
    target: { kind: "content", contentType: "nomination", title, url },
    surface: "nominate_prototype_rally",
    url,
    text: message,
  });

  const rally: Rally | null = data
    ? {
        data,
        message,
        setMessage,
        tone,
        setTone,
        backing,
        includeAmount,
        setIncludeAmount,
        slides,
        cardIndex,
        onShown,
        catalysts,
        catalystsResearching: researching,
        catalystPair,
        taggedIds: shownTagged,
        pendingIds,
        removableIds: shownEdits.mine,
        toggleCatalyst,
        addCatalystByHandle,
        removeAddedCatalyst,
        share: (platform) => void share(platform, { catalysts_tagged: taggedHandles.length }),
        copied,
        canNativeShare,
      }
    : null;
  // A pick clears the edit so the new tone is what the fan sees.
  const tones = {
    tone,
    pick: (next: ToneType) => {
      setTone(next);
      setMessage(null);
    },
  };
  return (
    <RallyToneContext value={tones}>
      <RallyContext value={rally}>{children}</RallyContext>
    </RallyToneContext>
  );
}

/** Whether the amount choice shows: only for a committed amount, so a plain vote rally cannot reach the pledge templates. */
export function rallyOffersAmount(rally: Rally): boolean {
  return offersAmountToggle(rally.backing);
}

/**
 * Title or lead: the server's signed-out text (the frame's text hole) until the data is there, then
 * the data's. Where a signed-in fan's copy can differ (their own money in the URL), a visitor the
 * hint says is signed in sees the line's pulse instead of the signed-out text (`html[data-auth=in]`).
 */
export function RallyCopy({ field, signedOut, followsViewer, bone }: { field: "title" | "lead"; signedOut: string; followsViewer: boolean; bone: string }) {
  const data = useStepData<RallyData>();
  if (data) return <>{data.copy[field]}</>;
  if (!followsViewer) return <>{signedOut}</>;
  return (
    <>
      <span className="[html[data-auth=in]_&]:hidden">{signedOut}</span>
      <span className="hidden [html[data-auth=in]_&]:inline">
        <TextBone text={bone} />
      </span>
    </>
  );
}

/** The always-editable message: rendered for real, disabled and pulsing until the data is there. */
export function RallyMessage() {
  const rally = useRally();
  return (
    <textarea
      {...pendingProps(rally !== null, s.messageEdit)}
      value={rally?.message ?? ""}
      onChange={(e) => rally?.setMessage(e.target.value)}
      aria-label="Edit your share message"
    />
  );
}

/** The tone chips: pick the text template. Live from first paint: they need no data (only texts, images and content pulse). */
export function RallyTones() {
  const tones = useContext(RallyToneContext);
  const tone = tones?.tone ?? "casual";
  return (
    <div className={s.toneRow} role="group" aria-label="Tone">
      {TONES.map((t) => (
        <button
          key={t.id}
          type="button"
          className={tone === t.id ? `${s.toneChip} ${s.toneChipOn}` : s.toneChip}
          aria-pressed={tone === t.id}
          onClick={() => tones?.pick(t.id)}
        >
          <span aria-hidden="true">{t.emoji}</span>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The X logo. lucide has no X mark; path taken verbatim from the production share row
 * (components/engage/ShareSocialButtons.tsx) so both surfaces draw the same mark.
 */
export function XMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={s.platformGlyph} aria-hidden="true">
      <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
    </svg>
  );
}

/** The step's primary: Share on X, sized to its own label. Pending until the data is there. */
export function RallySharePrimary() {
  const rally = useRally();
  return (
    <button type="button" {...pendingProps(rally !== null, s.sharePrimary)} onClick={() => rally?.share("x")}>
      <XMark />
      Share on X
    </button>
  );
}

/**
 * Back and the quiet exit. No primary here: sharing IS the primary action. Pending (disabled
 * buttons) until the data says where they go (and whether there is a Back: a rally entry has
 * nothing behind it), then links: a tap shows the pending bar, and nothing is pushed by hand.
 */
export function RallyActions() {
  const rally = useRally();
  const data = rally?.data ?? null;
  // Done, prefetched whole once the data says where the exit goes (page.md §11); an exit back to a
  // caller's page (`back=`) is not a flow step and stays off.
  useNextStepPrefetch(data?.doneHref ?? null);
  return (
    <div className={s.stepActions}>
      {data === null ? (
        <button type="button" {...pendingProps(false, s.btnGhost)}>
          Back
        </button>
      ) : data.backHref === null ? (
        <span aria-hidden="true" />
      ) : (
        <SiteLink href={data.backHref} prefetch={false} scroll={false} className={s.btnGhost}>
          Back
        </SiteLink>
      )}
      <div className={s.stepActionsEnd}>
        {data === null ? (
          <button type="button" {...pendingProps(false, s.btnSecondary)}>
            <TextBone text="Share later" />
          </button>
        ) : (
          // A hand-back to the caller with nothing to update (a share-only visit) goes back through history (`flowExit.ts`).
          <SiteLink
            href={data.doneHref}
            prefetch={false}
            scroll={false}
            className={s.btnSecondary}
            onClick={(e) => onExitClick(e, data.doneHref)}
          >
            {data.deferLabel}
          </SiteLink>
        )}
      </div>
    </div>
  );
}

/** The share step's own edits to the catalyst row: who it added (and which of them it put on the list), who it removed. */
type RowEdits = { added: TagCatalyst[]; mine: ReadonlySet<string>; removed: ReadonlySet<string> };
type RowEdit = { kind: "add"; catalyst: TagCatalyst; mine?: boolean } | { kind: "remove"; id: string };

function applyRowEdit(edits: RowEdits, edit: RowEdit): RowEdits {
  if (edit.kind === "remove") {
    const mine = new Set(edits.mine);
    mine.delete(edit.id);
    return { added: edits.added.filter((c) => c.id !== edit.id), mine, removed: new Set(edits.removed).add(edit.id) };
  }
  const c = edit.catalyst;
  const removed = new Set(edits.removed);
  removed.delete(c.id);
  return {
    added: [c, ...edits.added.filter((x) => x.id !== c.id && x.handle !== c.handle)],
    mine: edit.mine ? new Set(edits.mine).add(c.id) : edits.mine,
    removed,
  };
}
