import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Copy, Download, MessageCircle, PenLine, Share2, Square, TrendingUp, Video } from "lucide-react";
import { useShare, type SharePlatform } from "@/hooks/useShare";
import { useMediaRecorder } from "@/hooks/useMediaRecorder";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import type { Podcast } from "@/interfaces/podcast";
import type { ToneType, VoteResult } from "@/components/podcast/v3/universal-share/types";
import { TONES } from "@/components/podcast/v3/universal-share/constants";
import { generateShareMessage } from "@/components/podcast/v3/universal-share/shareMessageUtils";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { PairChip } from "./PairChip";
import { WHY_PROMPTS, type Show, type Speaker } from "./data";
import { VideoRecorder, type RecordedTake } from "./VideoRecorder";
import { withInviteRef, type Payoff } from "./logic";
import {
  rallyCopyFor,
} from "./pledgeLogic";
import {
  amountToggleLabel,
  initialSlideIndex,
  offersAmountToggle,
  shareCardSlides,
  shareSlideAlt,
  useShareCardDeck,
  type BackingFacts,
  type NominationCustomCard,
} from "./shareCard";
import { withCatalystTags, type TagCatalyst } from "./liveData";
import { CatalystTagRow } from "./CatalystTagRow";
import { nominationShareUrl } from "./shareUrl";
import { rallyCardParam, withCardParam } from "./backerShare";
import { useCardShareLink } from "./useCardShareLink";

interface StepProps {
  speaker: Speaker;
  show: Show;
  payoff: Payoff;
}

/*
 * The take outlives the component. CommentStep unmounts on every trip through
 * the stepper — including at the commit itself, when the flow advances to
 * rally — and losing a fan's recording because they pressed Back would be the
 * worst outcome on this step. Production's comment step persists its blob at
 * module level for exactly this reason (ChangeOrgCommentStep.tsx's
 * _persistedRecordedBlob).
 */
let persistedTake: RecordedTake | null = null;

/**
 * Hand the recorded take to whoever can upload it, clearing the stash.
 *
 * The upload cannot live in this file: production's upload init
 * (POST /api/v2/podcasts/{id}/nominations/{handle}/videos/upload) requires the
 * committed vote's signature_id, and the commit result never reaches this step
 * — useVoteCommit's onCommitted callback carries no payload, and the flow
 * unmounts this step the moment it fires. Once NominateFlow threads the
 * signature id through, it calls this right after the commit and runs
 * production's upload sequence (init -> upchunk to Mux -> poll /videos/{id}/status).
 */
export function consumeRecordedVideo(): RecordedTake | null {
  const take = persistedTake;
  persistedTake = null;
  return take;
}

/**
 * The X logo. lucide has no X mark, and the old row used its generic "share"
 * glyph in its place, so the one button everybody looks for was wearing the
 * wrong logo. Path taken verbatim from the production share row
 * (components/engage/ShareSocialButtons.tsx) so both surfaces draw the same
 * mark.
 */
function XMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={s.platformGlyph} aria-hidden="true">
      <path d="M18.244 2H21l-6.552 7.486L22 22h-6.797l-4.93-6.453L4.6 22H1.84l7.02-8.022L1.5 2h6.93l4.46 5.892L18.244 2zm-2.4 18h1.83L7.244 4H5.3l10.544 16z" />
    </svg>
  );
}

/**
 * Step two. Two ways in, the same as production: write it, or say it. The
 * written box is the default because it is the one a reviewer can actually
 * finish here.
 *
 * The starter prompts are questions, never pre-written opinions: a canned
 * sentence arguing why a real person belongs on a real show would put words
 * in a fan's mouth about someone who never agreed to them.
 */
export function CommentStep({
  speaker,
  show,
  comment,
  onComment,
  onContinue,
  onBack,
  committing = false,
  variant = "vote",
  initialMode = "write",
  hideBack = false,
  recorder,
  hasRecording = false,
  busyLabel,
  notice,
}: StepProps & {
  comment: string;
  onComment: (next: string) => void;
  onContinue: () => void;
  onBack: () => void;
  /** The vote is being written. Both forward controls hold while it is. */
  committing?: boolean;
  /**
   * "vote" is the full journey (this step commits the vote); "voice" is the
   * already-voted entry, where the step attaches words to a vote that exists —
   * so the copy stops claiming a vote is about to happen. "pledge" and "boost"
   * are the same act again, offered AFTER the money lands (2026-08-19 founder
   * round): the vote exists because the takeover minted it, and the lead names
   * the thing that just happened rather than a vote the fan may not remember
   * casting. The two money variants differ by ONE noun, so they are two branches
   * of one sentence rather than two sentences.
   */
  variant?: "vote" | "voice" | "pledge" | "boost";
  /** Which tab opens first — the Featured Videos CTA lands on "record". */
  initialMode?: "write" | "record";
  /** Voice entries start here; there is no earlier step to go back to. */
  hideBack?: boolean;
  /**
   * A recorder to mount in the record tab in place of the step's own
   * journey recorder — the voice entry passes VoiceRecordPanel, whose take
   * uploads against the existing signature at the commit.
   */
  recorder?: React.ReactNode;
  /** Whether the mounted `recorder` currently holds a take. */
  hasRecording?: boolean;
  /** What the primary reads while committing ("Saving your voice"). */
  busyLabel?: string;
  /**
   * A sentence explaining why the fan is on THIS step, rendered above the heading.
   *
   * The pledge takeover uses it: its vote gate routes a fan who has not voted here
   * rather than refusing them, and arriving on a comment step you did not ask for
   * with nothing to explain it is the kind of silent redirect that reads as a bug.
   */
  notice?: React.ReactNode;
}) {
  const [mode, setMode] = useState<"write" | "record">(initialMode);
  /* A recorded take is content too, so the step must not offer to "skip"
     once one exists. Seeded from the module stash so a trip Back through the
     stepper does not silently discard a recording. */
  const [take, setTake] = useState<RecordedTake | null>(() => persistedTake);
  useEffect(() => {
    persistedTake = take;
  }, [take]);
  /* Set when the camera was declined; rendered back in Write mode so the fan
     is told what happened instead of staring at a dead black box. */
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const hasSomething =
    comment.trim() !== "" || (recorder ? hasRecording : take !== null);

  return (
    <div className={s.stepWrap}>
      <PairChip speaker={speaker} show={show} />
      <div className={s.stepCard}>
        {notice}
        <h2 className={s.stepTitle}>
          {variant === "vote" ? "Tell us why you are voting!" : "Add your voice."}
        </h2>
        <p className={`${s.stepSub} ${s.stepSubLead}`}>
          {variant === "pledge" || variant === "boost"
            ? `Your ${variant} is recorded. Say why ${speaker.shortName} on ${show.name} matters, and your words travel with it.`
            : variant === "voice"
              ? `You already voted for this one. Say why ${speaker.shortName} on ${show.name} matters, and your words travel with your vote.`
              : `Your comment adds depth and signals why this guest appearing on ${show.name} would be valuable.`}
        </p>

        <div className={s.modeRow} role="tablist" aria-label="How to comment">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            className={mode === "write" ? `${s.modeBtn} ${s.modeBtnOn}` : s.modeBtn}
            onClick={() => setMode("write")}
          >
            <PenLine size={15} aria-hidden="true" />
            Write a comment
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "record"}
            className={mode === "record" ? `${s.modeBtn} ${s.modeBtnOn}` : s.modeBtn}
            onClick={() => {
              // A fresh attempt clears the old refusal: the browser will be
              // asked again, and a stale notice would contradict the prompt.
              setCameraNotice(null);
              setMode("record");
            }}
          >
            <Video size={15} aria-hidden="true" />
            Record video message
          </button>
        </div>

        {mode === "write" ? (
          <>
            {cameraNotice ? (
              <p className={s.stepXNotice} role="status">
                {cameraNotice}
              </p>
            ) : null}
            <textarea
              className={s.textarea}
              value={comment}
              onChange={(e) => onComment(e.target.value)}
              placeholder={`Why ${speaker.shortName} on ${show.name}?`}
              aria-label={`Why ${speaker.name} on ${show.name}?`}
            />
            {/* The starter-prompt chips are gone. The line that replaces them
                is the one thing a fan actually needs to know before writing:
                where this ends up. It sat in the subtext above, where it was
                the third sentence of a paragraph nobody reads to the end. */}
            <p className={s.textareaNote}>
              It could also be featured throughout the dLogos ecosystem.
            </p>
          </>
        ) : (
          recorder ?? (
            <VideoRecorder
              take={take}
              onCaptured={setTake}
              onDenied={() => {
                setCameraNotice("Camera access was declined. You can write a comment instead.");
                setMode("write");
              }}
            />
          )
        )}

        {/*
         * "Add your voice" is the step's own name for its action, matching the
         * production comment step's button exactly. Skipping is a real option
         * and stays available, but it is a quiet text link rather than a
         * second button competing with the ask, which is also how production
         * ranks the two.
         *
         * The primary is held at reduced strength until there is something to
         * add: it is live from the first render (skipping is legitimate, so it
         * must never be disabled), but it does not claim full weight for an
         * action that would currently submit nothing.
         */}
        <div className={s.stepActions}>
          {hideBack ? (
            <span aria-hidden="true" />
          ) : (
            <button type="button" className={s.btnGhost} onClick={onBack}>
              Back
            </button>
          )}
          <div className={s.stepActionsEnd}>
            {/* Both commit the vote. Skipping means "record it without a
                comment", not "do not record it" — the fan already asked for
                this pairing, and losing that because they had nothing to add
                would be the worst outcome on this step. */}
            <button
              type="button"
              className={s.btnQuiet}
              onClick={onContinue}
              disabled={committing}
            >
              Skip for now
            </button>
            <button
              type="button"
              className={hasSomething ? s.btnPrimary : `${s.btnPrimary} ${s.btnPrimaryWaiting}`}
              onClick={onContinue}
              disabled={committing}
            >
              {committing ? busyLabel ?? "Recording your vote" : "Add your voice"}
              {committing ? null : <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Step three. Sharing runs through hooks/useShare, the app's single share
 * chokepoint: it performs the action and fires the analytics together, so a
 * share cannot happen untracked. Hand-rolling an intent URL or a
 * clipboard-copy here is banned by an ESLint rule, and the rule is right.
 *
 * The target is a `content` share rather than a `guest` one on purpose. A
 * guest share writes a durable nomination_shares row, and most pairings a fan
 * can build on this stage have no nomination to write against.
 */
export function RallyStep({
  speaker,
  show,
  payoff,
  message,
  onMessage,
  onContinue,
  onBack,
  variant = "after-vote",
  inviteCode = null,
  hideBack = false,
  deferLabel = "Share later",
  pledge = null,
  boost = null,
  backerName = null,
  countIncludesYou = false,
  voterNumber = null,
  initialCardId = null,
  catalysts = [],
  catalystsResearching = false,
  customCards = [],
  comment = null,
}: StepProps & {
  /** The fan's edit, or null while the derived message stands. */
  message: string | null;
  /** null clears the edit, so a tone change can take effect (production's
   *  handleToneChange does exactly this). */
  onMessage: (next: string | null) => void;
  onContinue: () => void;
  onBack: () => void;
  /**
   * "after-vote" is the journey's step three: the fan's vote just committed,
   * so the copy says so and the count includes them. "share" is the rally
   * entry over an existing nomination (the page's Rally buttons), where no
   * vote happened in this session — the copy must not claim one, and the
   * count is the nomination's own.
   *
   * "after-pledge" is the pledge takeover's third step. The vote happened
   * EARLIER (a pledge requires one, P5-R2), so the count is the nomination's own
   * here too, and the fact worth adding is the pledge.
   */
  variant?: "after-vote" | "share" | "after-pledge" | "after-boost";
  /**
   * The pledge just made, so the share message can carry it.
   *
   * TWO DEVICES, both production's own (S5). The SNIPPET comes from
   * `generateShareMessage`'s existing `includePledge` / `pledgeAmountCents` /
   * `pledgeOrganizationName` parameters, and the VERB from `pledgedAmountCents` on
   * `VoteResult` — which Track B delivered in `shareMessageUtils`, so "voted and pledged"
   * now ships. (An earlier round left the verb alone because that file belonged to another
   * track mid-phase; that decision is reversed, and the plan always said the verb ships.)
   *
   * Note the two are not redundant: the verb never quotes a figure, and the snippet is
   * where the amount and the organization are named.
   */
  pledge?: { amountCents: number; organizationName: string | null } | null;
  /**
   * A COMMITTED boost, for the boost share card and the "voted and boosted"
   * verb (t123). Supplied by the boost takeover from the SERVER's paid row —
   * never from the amount the fan chose — and gated below through
   * `rallyCopy.claimsBoost` exactly as the pledge is, so an after-vote step
   * handed a boost prop can no more mint a boost card than a pledge one.
   */
  boost?: { amountCents: number } | null;
  /**
   * The backer as they are listed publicly ("Jane D."), or null.
   *
   * NULL IS A REAL ANSWER: a fan who chose not to be named publicly gets a card
   * with no name on it, not one reading "Anonymous" and not one reading "a fan".
   * The card is theirs to post; contradicting the listing choice they just made,
   * or inventing a stand-in, are both worse than one fewer line.
   */
  backerName?: string | null;
  /**
   * The pair read ALREADY counts this fan's vote.
   *
   * "after-vote" normally means the vote committed inside this flow, AFTER the
   * pair status was read, so votes + 1 is the honest total. The nomination
   * page's own vote is written BEFORE the flow opens, so there the read already
   * includes it and adding one would put a vote on the card nobody cast.
   */
  countIncludesYou?: boolean;
  /**
   * The sharer's own position on the board, whenever it is known — from the vote
   * this flow just committed, or from the ordinal they clicked to get here. Adds
   * the "Voter #N" card to the deck; it does NOT decide which card opens.
   */
  voterNumber?: number | null;
  /**
   * Which card the deck opens on, by slide id ("voter", "pledge", "boost", ...).
   *
   * SEPARATE FROM THE ORDER ON PURPOSE. The deck used to be reordered so whatever
   * the fan came for sat at slide 0, which meant the running order changed with
   * the entry. The caller knows WHY the step opened and says so here;
   * `initialSlideIndex` resolves it against the slides that actually exist,
   * falling back to the lead card, so an id this render has no slide for can
   * never open on nothing.
   */
  initialCardId?: string | null;
  /** The sharer's signature.invite_code, carried into the link as ?ref=. */
  inviteCode?: string | null;
  /** Rally entries start here; there is no earlier step to go back to. */
  hideBack?: boolean;
  /** What the quiet exit reads ("Share later", or "Done" for rally-only). */
  deferLabel?: string;
  /**
   * The nomination's key catalysts, as tag pills inside Customize. Empty for
   * a pairing with none set (most), and the row simply does not render —
   * tagging is an offer the page makes only when the campaign named people
   * to make it about.
   */
  catalysts?: TagCatalyst[];
  /** Catalyst research is running for this pairing: show the placeholder row. */
  catalystsResearching?: boolean;
  /**
   * The nomination's own admin-uploaded cards (the same ones already showing
   * in this page's hero carousel), added to the deck right behind the default
   * tone — see `shareCardSlides`. Empty for the (large) majority of
   * nominations nobody has uploaded custom art for, and the deck simply keeps
   * its usual five tone templates.
   */
  customCards?: NominationCustomCard[];
  /**
   * The fan's own reason from the Comment step, if there was one — blended
   * into the opening line via `generateShareMessage`'s `comment` option
   * (production's ChangeOrgRallyStep does the same), rather than replacing
   * the generated message. Null for entries with no Comment step ahead of
   * Rally (a bare "share" entry over an existing nomination), in which case
   * the message is unchanged.
   */
  comment?: string | null;
}) {
  // Every share action below (Share on X, copy, native, message, WhatsApp,
  // Facebook, Instagram) goes through the ONE useShare binding, so this url
  // is the only place the destination is decided. ?ref= carries the sharer's
  // invite code so a rally share stays attributable (withInviteRef).
  const baseUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return withInviteRef(nominationShareUrl(payoff, speaker, show, window.location.origin), inviteCode);
  }, [payoff, speaker, show, inviteCode]);

  /*
   * TWO SEPARATE CONTROLS, per review. The tone chips change the TEXT COPY
   * only, and the card image has its own left/right arrows — the split the
   * production engage modal already makes (ChangeOrgRallyStep: TONES ->
   * generateShareMessage for the message, ShareImagePreview's own navigation
   * for the card). One set of chips driving both was this prototype's
   * invention, and it meant the fan could not pick a card they liked without
   * also rewriting their words.
   */
  const [textTone, setTextTone] = useState<ToneType>("casual");
  const rallyCopy = rallyCopyFor(variant, pledge, boost);

  /*
   * THE HONESTY GATE, in one place, feeding BOTH the card and the text.
   *
   * `rallyCopy.claimsPledge` is the same decision that already governs the
   * headings and the share verb: it is false for every variant that did not
   * produce a pledge, and false for a zero. Routing the card through it too is
   * what makes "the amount-bearing template renders only from the committed
   * pledge" a property of the code rather than a convention — a `pledge` prop
   * handed to an after-vote step cannot mint a pledge card any more than it can
   * mint a pledge sentence.
   *
   * The amounts are the only inputs. There is no draft, no field and no local
   * mirror in scope here, so there is nothing else the card could be drawn from.
   */
  const backing: BackingFacts = useMemo(
    () => ({
      pledgeAmountCents: rallyCopy.claimsPledge && pledge ? pledge.amountCents : null,
      boostAmountCents: rallyCopy.claimsBoost && boost ? boost.amountCents : null,
      backerName,
    }),
    [rallyCopy.claimsPledge, rallyCopy.claimsBoost, pledge, boost, backerName]
  );

  /*
   * Default ON. A fan who just pledged and opens Customize is looking at a card
   * that already names their amount; starting it off would hide the thing the
   * two templates exist to offer a choice about.
   */
  const [includeAmount, setIncludeAmount] = useState(true);

  /*
   * Which catalysts the fan chose to tag. Default NONE: @-mentioning real
   * people from a fan's own post is the fan's call to make, pill by pill —
   * an opt-out default would have every share ping the whole catalyst list.
   */
  const [taggedIds, setTaggedIds] = useState<ReadonlySet<string>>(() => new Set());
  // Catalyst order, not toggle order, so the tags read in the section's own
  // ranking (supported first) however the pills were clicked.
  const taggedHandles = useMemo(
    () => catalysts.filter((c) => taggedIds.has(c.id)).map((c) => c.handle),
    [catalysts, taggedIds]
  );

  const slides = useMemo(
    () => shareCardSlides(backing, includeAmount, voterNumber, customCards),
    [backing, includeAmount, voterNumber, customCards]
  );
  /*
   * Seeded ONCE, from the entry that opened the step. A lazy initializer rather
   * than an effect: an effect would move the card out from under a fan who had
   * already paged away by the time it ran.
   */
  const [cardIndex, setCardIndex] = useState(() => initialSlideIndex(slides, initialCardId));
  const slide = slides[cardIndex] ?? slides[0];
  const showAmountToggle = offersAmountToggle(backing);

  /*
   * Production's own copy, verbatim, via the same generator the engage modal
   * calls — not a local restatement that would drift. By this step the vote
   * HAS committed (it is cast at the comment commit), so "Just voted for X"
   * is true even for a pairing that did not exist five minutes ago, and the
   * count is the real one including this fan's vote.
   */
  /*
   * Which count is true depends on how the fan got here. After the journey's
   * commit, the pair query still holds the pre-vote count, so votes + 1
   * (payoff.yourVote) is the real total. On a rally entry nothing was cast in
   * this session, so the nomination's own count is the honest one — adding one
   * would put a vote on the card that nobody cast.
   */
  const shownCount =
    (variant === "after-vote" && !countIncludesYou ? payoff.yourVote : payoff.votes) ?? 0;

  const generated = useMemo(() => {
    const voteResult: VoteResult = {
      nominee: {
        id: speaker.key,
        // getNomineeDisplay prefers @handle and falls back to first_name, so
        // the full name goes there: an X-less speaker should read as their
        // name, never as "this guest".
        first_name: speaker.name,
        x_handle: speaker.handle ? `@${speaker.handle}` : "",
        image_url: speaker.imageUrl || undefined,
      },
      votesCount: shownCount,
      /* The verb switch's boost half: "voted and boosted" only from a boost that
         landed, through the same gate as the card. */
      boostedAmountCents: rallyCopy.claimsBoost && boost ? boost.amountCents : 0,
      /*
       * The verb switch (S5). Gated on the same decision as the headings and the snippet,
       * so a rally step that makes no pledge claim cannot produce a message that does.
       */
      ...(rallyCopy.claimsPledge && pledge ? { pledgedAmountCents: pledge.amountCents } : {}),
    };
    /*
     * The toggled catalysts ride the DERIVED message ("cc @a @b", before the
     * footer), so the textarea always shows exactly what will be shared. A
     * pill toggle clears any manual edit first — same contract as the tone
     * chips — which is what keeps this compositional rather than a regex
     * edit of whatever the fan typed.
     */
    const base = generateShareMessage({
      tone: textTone,
      podcast: { name: show.name } as Podcast,
      voteResult,
      includeVoterCount: false,
      includeTopic: false,
      includeQuestion: false,
      /*
       * The pledge, through the generator's own snippet rather than a sentence
       * appended here: it names the organization when there is one, and it is the
       * same string every other pledge-aware share surface produces.
       */
      /*
       * Gated on the same decision the headings use, so the message cannot claim a
       * pledge the step above it does not — AND on the fan's own choice, which is
       * what "Include the amount" controls.
       *
       * THE VERB SURVIVES THE TOGGLE, DELIBERATELY. `pledgedAmountCents` above
       * produces "voted and pledged" and never quotes a figure; the snippet is
       * where the money is named. So turning the amount off drops the figure and
       * keeps the fact, which is what the control says it does. Dropping the verb
       * too would hide a pledge the fan chose to make public.
       */
      includePledge: rallyCopy.claimsPledge && includeAmount,
      ...(rallyCopy.claimsPledge && includeAmount && pledge
        ? { pledgeAmountCents: pledge.amountCents }
        : {}),
      ...(pledge?.organizationName ? { pledgeOrganizationName: pledge.organizationName } : {}),
      // The comment the fan just wrote, folded into the opening line rather
      // than replacing the message — see the `comment` prop's doc comment.
      comment,
    });
    return withCatalystTags(base, taggedHandles);
  }, [textTone, speaker, show.name, shownCount, pledge, boost, rallyCopy.claimsPledge, rallyCopy.claimsBoost, includeAmount, taggedHandles, comment]);

  // Derived unless the fan has said otherwise. The edit is held by the flow,
  // because this component unmounts on every trip through the stepper.
  const resolved = message ?? generated;

  const toggleCatalyst = (id: string) => {
    setTaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    // Same contract as the tone chips: clear the edit so the derived message —
    // now with (or without) the tag — is what the fan sees. An edit silently
    // outranking the pill would make the toggle look broken.
    onMessage(null);
  };

  const deck = useShareCardDeck(
    slides,
    {
      guestName: speaker.name,
      podcastName: show.name,
      // The card states the honest count for this entry (see shownCount above).
      // Never a rounded-up or invented total; zero would be visible rather than
      // wrong-looking if the derivation changed.
      voteCount: shownCount,
      guestImageUrl: speaker.imageUrl || undefined,
      podcastImageUrl: show.imageUrl || undefined,
      backing,
    },
    // Slug-first, matching the vote chokepoint's own storage key (d10) — see
    // ShareCardIdentity's doc comment for why the bare handle alone would miss.
    { podcastSlug: show.slug, shareIdentity: speaker.slug || speaker.handle }
  );
  const card = deck.get(slide.id);

  /*
   * ── THE FAN'S OWN CARD ON THE RECIPIENT'S SCREEN (A3) ──
   *
   * The deck has always DRAWN the pledge and boost cards locally; the link the
   * fan posted carried no `?t=`, so the unfurl was the generic default and their
   * card never left the tab. It is uploaded to its deterministic storage path now
   * and the link names that path, which is exactly the mechanism the boost card
   * has used since it shipped.
   *
   * DERIVED FROM THE SELECTED SLIDE, so what a recipient sees is what the fan was
   * looking at when they pressed share. Paging back to a tone card drops the param
   * and restores the default link — the honest behaviour, since the tone templates
   * are the generic ones and there is no personalized object for them.
   *
   * A CUSTOM CARD ALREADY HAS ITS PARAM: `c{slot}` is the exact code the
   * nomination page's own og:image chain and hero carousel resolve
   * (`buildSlideShareUrl`), so a fan sharing from that slide needs no upload —
   * `useBackerCardUpload` below already skips any `blob:` src, which is all a
   * custom slide's deck entry ever produces.
   */
  const shareIdentity = speaker.slug || speaker.handle || null;
  // Every slide names itself on the link (rallyCardParam); a card drawn here
  // gets its param from useCardShareLink below, once it is in storage.
  const cardParam = rallyCardParam(slide, card?.src, inviteCode, shareIdentity);
  const drawnCardKey =
    cardParam === null && (slide.kind === "tone" || slide.kind === "voter") && card?.src
      ? `rally|${slide.id}|${slide.label}|${shownCount}|${speaker.name}|${show.name}`
      : null;
  const url = useCardShareLink({
    cardKey: drawnCardKey,
    dataUrl: card?.src,
    podcastSlug: show.slug,
    nomineeSlug: shareIdentity?.replace(/^@/, "") ?? null,
    baseUrl: withCardParam(baseUrl, cardParam),
    live: Boolean(shareIdentity && show.slug && baseUrl),
  });

  // No trailing period, matching the payoff headline (review item 10).
  const title = `${speaker.name} on ${show.name}`;

  // The EDITED message is what gets shared. Showing a preview the fan can
  // change and then posting something else would be the worst of both.
  const { share, copied, canNativeShare } = useShare({
    target: { kind: "content", contentType: "nomination", title, url },
    surface: "nominate_prototype_rally",
    url,
    text: resolved,
  });

  // Every share records how many catalysts it tagged (share_v1:* property; no new event).
  const shareTagged = (platform: SharePlatform) => share(platform, { catalysts_tagged: taggedHandles.length });

  return (
    <div className={s.stepWrap}>
      <PairChip speaker={speaker} show={show} />
      <div className={s.stepCard}>
        {/*
         * One decision, in pledgeLogic::rallyCopyFor, keyed on whether a pledge
         * EXISTS rather than on the variant alone — so an "after-pledge" step that
         * somehow arrives without one states the nomination framing instead of
         * congratulating a $0 pledge.
         */}
        <h2 className={s.stepTitle}>{rallyCopy.title}</h2>
        <p className={`${s.stepSub} ${s.stepSubLead}`}>{rallyCopy.lead}</p>

        {/*
         * THE CARD LEADS (Brian, 2026-09-26): the image is what a fan is about to put in
         * front of people, so it comes first and the message that travels with it second.
         */}
        {/*
         * The real SEO card, drawn by production's own canvas code at
         * 1200x630 (see shareCard.ts). It renders to a local canvas and is
         * never uploaded: the production entry points write into the
         * `seo-images` bucket, and a prototype has no business minting storage
         * objects for a pairing a fan invented a moment ago.
         */}
        <div className={s.shareImageFrame}>
          {card.src ? (
            // The alt names WHICH card is on screen, because the navigation
            // below changes it and a reader on a screen reader otherwise pages
            // through five identical descriptions.
            // eslint-disable-next-line @next/next/no-img-element
            <img className={s.shareImage} src={card.src} alt={shareSlideAlt(slide)} />
          ) : (
            <div className={card.loading ? `${s.shareImageWait} ${s.shareImagePulse}` : s.shareImageWait}>
              {card.loading ? "Drawing your card" : "Card preview unavailable"}
            </div>
          )}
          {/* The card's OWN navigation. Cycles the five templates without
              touching the message, wrapping at both ends. */}
          <button
            type="button"
            className={`${s.cardNavBtn} ${s.cardNavPrev}`}
            aria-label="Previous card design"
            onClick={() => setCardIndex((i) => (i + slides.length - 1) % slides.length)}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${s.cardNavBtn} ${s.cardNavNext}`}
            aria-label="Next card design"
            onClick={() => setCardIndex((i) => (i + 1) % slides.length)}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <span className={s.cardNavDots} aria-hidden="true">
            {slides.map((sl, i) => (
              <span key={sl.id} className={i === cardIndex ? `${s.cardNavDot} ${s.cardNavDotOn}` : s.cardNavDot} />
            ))}
          </span>
          {/* card.src is a data URL of the finished canvas, so the download
              is the exact image on screen — no endpoint, no re-render. */}
          {card.src ? (
            <a className={s.stepXDownload} href={card.src} download={`dlogos-${show.slug}-${slide.id}.jpg`}>
              <Download size={13} aria-hidden="true" />
              Download image
            </a>
          ) : null}
        </div>

        {/*
         * Customize your message (Ankit, 2026-09-29): one open section, no toggle.
         * The always-editable message; the four tones under it, which pick the text
         * template and the card above; the amount choice when there is one; then
         * the catalysts to tag.
         */}
        <section className={s.messageCard} aria-labelledby="rally-customize-title">
          <div className={s.messageHead}>
            <h3 id="rally-customize-title" className={s.messageTitle}>
              Customize your message
            </h3>
          </div>

          <textarea
            className={s.messageEdit}
            value={resolved}
            onChange={(e) => onMessage(e.target.value)}
            aria-label="Edit your share message"
          />

          <div className={s.toneRow} role="group" aria-label="Tone">
            {TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={textTone === t.id ? `${s.toneChip} ${s.toneChipOn}` : s.toneChip}
                aria-pressed={textTone === t.id}
                onClick={() => {
                  setTextTone(t.id);
                  // Clear the edit so the new tone is what the fan sees,
                  // exactly as production's handleToneChange does. An edit
                  // that silently outranked every chip made the row look
                  // broken.
                  onMessage(null);
                }}
              >
                <span aria-hidden="true">{t.emoji}</span>
                {t.label}
              </button>
            ))}
          </div>

          {showAmountToggle ? (
            /*
             * The amount control, with the tones, because it is the same kind of
             * decision: what this share says about the fan. It renders only when a
             * committed amount exists, so a plain vote rally has no way to reach
             * the pledge templates at all.
             */
            <label className={s.cardOption}>
              <input
                type="checkbox"
                className={s.cardOptionBox}
                checked={includeAmount}
                onChange={(e) => setIncludeAmount(e.target.checked)}
              />
              <span className={s.cardOptionLabel}>{amountToggleLabel(backing)}</span>
            </label>
          ) : null}

          <CatalystTagRow
            catalysts={catalysts}
            taggedIds={taggedIds}
            onToggle={toggleCatalyst}
            researching={catalystsResearching}
          />
        </section>

        {/* Sized to its own label rather than to the card. A full-bleed bar
            for four words read as a banner, not a button. */}
        <div className={s.sharePrimaryRow}>
          <button type="button" className={s.sharePrimary} onClick={() => shareTagged("x")}>
            <XMark />
            Share on X
          </button>
        </div>

        {/*
         * The real brand marks, from the house Icon atom that the production
         * share row already uses, rather than lucide stand-ins. The old row
         * put a generic "share" glyph on X, a speech bubble on WhatsApp and a
         * different speech bubble on Messages, so three buttons were wearing
         * the wrong logo and two were indistinguishable.
         */}
        <div className={s.platformRow}>
          <button
            type="button"
            className={copied ? `${s.platformBtn} ${s.platformCopied}` : s.platformBtn}
            onClick={() => shareTagged("copy_link")}
            aria-label={copied ? "Link copied" : "Copy link"}
          >
            {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
          </button>
          {canNativeShare ? (
            <button
              type="button"
              className={s.platformBtn}
              onClick={() => shareTagged("native")}
              aria-label="Share with another app"
            >
              <Share2 size={18} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className={`${s.platformBtn} ${s.platformText}`}
            onClick={() => shareTagged("text")}
            aria-label="Share by message"
          >
            <MessageCircle size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`${s.platformBtn} ${s.platformX}`}
            onClick={() => shareTagged("x")}
            aria-label="Share on X"
          >
            <XMark />
          </button>
          <button
            type="button"
            className={`${s.platformBtn} ${s.platformInstagram}`}
            onClick={() => shareTagged("copy_link")}
            aria-label="Copy for Instagram"
          >
            <Icon variant="instagram" className={s.platformGlyph} />
          </button>
          <button
            type="button"
            className={`${s.platformBtn} ${s.platformWhatsapp}`}
            onClick={() => shareTagged("whatsapp")}
            aria-label="Share on WhatsApp"
          >
            <Icon variant="whatsapp" className={s.platformGlyph} />
          </button>
          <button
            type="button"
            className={`${s.platformBtn} ${s.platformFacebook}`}
            onClick={() => shareTagged("facebook")}
            aria-label="Share on Facebook"
          >
            <Icon variant="facebook" className={s.platformGlyph} />
          </button>
        </div>

        {/* No primary here. Sharing IS the primary action, and it is the
            row above; a violet "Done" beside it competes with the very thing
            the step is asking for. Deferring is the secondary, in the
            landing's own secondary token. */}
        <div className={s.stepActions}>
          {hideBack ? (
            <span aria-hidden="true" />
          ) : (
            <button type="button" className={s.btnGhost} onClick={onBack}>
              Back
            </button>
          )}
          <div className={s.stepActionsEnd}>
            <button type="button" className={s.btnSecondary} onClick={onContinue}>
              {deferLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
