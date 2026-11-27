import { ArrowRight, ChevronDown, HandHeart, Info } from "lucide-react";
import { Bone, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { BACKING_FILL_PLEDGE } from "@/lib/nomination/backingButtonFill";
import { HOW_PLEDGING_WORKS } from "@/lib/pledging/copy";
import { PLEDGE_TAKEOVER_COPY as COPY, PLEDGE_TAKEOVER_LINES as LINES, pledgeChargeSentence, pledgeTitlePairs } from "@/lib/nominate/pledgeLogic";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { cn } from "@/utils/utils";
import s from "../nominate.module.css";
import { ImagePulse, PENDING, pendingProps } from "../pulses";

/*
 * THE PLEDGE CARD'S PULSES (docs/routes/nominate.md, "Card steps: a static frame"). Hook-free.
 * The card is one component (`PledgeAmountStep`): before the step's data it renders these in the
 * places the data will fill (`pending`), and the pay column a signed-in fan gets while their part
 * loads. Same classes as the live elements; what names or counts data pulses (`TextBone`,
 * `ImagePulse`). Realistic texts: the reference pair's (`pledgeTakeoverStrings`).
 */

/** The headline stack before the data: every fixed title, each subtext (which names the board, the pair, the cause) pulsing. */
export const PENDING_TITLE_PAIRS = pledgeTitlePairs({
  totalCents: 142_500,
  backers: 7,
  guestName: "Demis Hassabis",
  showName: "Lex Fridman Podcast",
  beneficiaryName: "Girls Who Code",
  amountCents: 2_500,
  earmarkCents: 2_375,
});

/**
 * The cause's name in the release line's and the receipt row's pulses: a long real one, so the
 * lines it wraps to at 390 px are reserved (a 30-38 character name takes the release line to three
 * lines there and the receipt row to two; a short name leaves room under them). The card's name
 * line pulses one line: several causes are a one-line select there, ellipsised.
 */
const PULSE_CAUSE = "Electronic Frontier Foundation";

/** The mechanism, from the ONE copy source (D5). Never restated here. */
export function HowPledgingWorks() {
  return (
    <details className={s.pledgeTermsBlock}>
      <summary className={s.pledgeTermsSummary}>How pledging works</summary>
      <ul className={s.pledgeMechanism} data-testid="how-pledging-works">
        {HOW_PLEDGING_WORKS.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </details>
  );
}

/** A tooltip's trigger before its chunk loads: the icon in the button's own box. */
export function InfoIconPulse({ size }: { size: number }) {
  return (
    <span className={s.pledgeFeeInfo} aria-hidden="true">
      <Info size={size} aria-hidden="true" />
    </span>
  );
}

/** The recent-backers line (`RecentPledgeLine`) while the hole reads it. */
export function RecentPledgePulse() {
  return (
    <div className={s.pledgeRecentLine} aria-hidden="true">
      <HandHeart size={16} aria-hidden="true" className={s.pledgeRecentIcon} />
      <p className={s.pledgeRecentText}>
        <TextBone text={LINES.recentPledge("Emma S.", 25_000)} />
      </p>
    </div>
  );
}

/** Stripe's card form in its reserved box (`.pledgeCardBox`), boned, with the terms line under it. */
export function PledgeCardFieldsPulse() {
  return (
    <div className={s.pledgePayFrame} aria-hidden="true">
      <div className={s.pledgeCardBox}>
        <Bone className={s.pledgeCardBone} />
      </div>
      <p className={s.pledgeTermsBlock}>
        <span className={s.pledgeTermsSummary}>{COPY.payTerms}</span>
      </p>
    </div>
  );
}

/** "Pledging as …", the signed-in fan's line in the main column, while their part loads. */
export function PledgingAsPulse() {
  return (
    <p className={cn(s.pledgeIdentityKnown, "hidden [html[data-auth=in]_&]:block")} aria-hidden="true">
      <TextBone text={LINES.pledgingAs("Ankit Bhatia", "ankit.bhatia@example.com")} />
    </p>
  );
}

/** The way out before its href is known: its box, the label pulsing. */
export function ExitPulse() {
  return (
    <span className={cn(s.btnQuiet, PENDING)} aria-disabled="true">
      <TextBone text={COPY.skipPledge} />
    </span>
  );
}

/**
 * The pay column a signed-in fan gets (the card form, the press, the fine print, the way out),
 * pulsing: in the static frame, and in the live form while their part loads. `exit`: the live
 * link when the step's data is in.
 */
export function SignedInPayPulse({ exit = null }: { exit?: { href: string; label: string } | null }) {
  return (
    <>
      <PledgeCardFieldsPulse />
      <div className={s.pledgePressActions}>
        <button type="button" {...pendingProps(false, `${s.btnPledge} ${s.pledgePress} ${BACKING_FILL_PLEDGE}`)}>
          <TextBone text={LINES.pledgeButton("$25")} />
          <ArrowRight size={16} aria-hidden="true" />
        </button>
        <p className={s.pledgeFinePrint}>
          {pledgeChargeSentence(null)} {COPY.payProcessor}
        </p>
        {exit ? (
          <SiteLink className={s.btnQuiet} href={exit.href} scroll={false}>
            {exit.label}
          </SiteLink>
        ) : (
          <ExitPulse />
        )}
      </div>
    </>
  );
}

/** The cause's card before the data: the logo's box and the name and release line pulsing. */
export function BeneficiaryPulse() {
  return (
    <div className={s.pledgeBeneficiary} aria-hidden="true">
      <span className={s.pledgeBenRing}>
        <span className={cn(s.pledgeBenInner, "relative")}>
          <ImagePulse />
        </span>
      </span>
      <div className={s.pledgeBenBody}>
        <div className={s.pledgeBenHead}>
          <p className={s.pledgeBenName}>
            <TextBone text="Girls Who Code" />
          </p>
          <span className={s.pledgeBenCaret}>
            <ChevronDown size={18} aria-hidden="true" />
          </span>
        </div>
        <p className={s.pledgeBenRelease}>
          <TextBone text={LINES.releasedTo("$23.75", PULSE_CAUSE)} />
        </p>
      </div>
    </div>
  );
}

/** The receipt before the data: its three rows, the figures and the cause pulsing. */
export function ReceiptPulse() {
  return (
    <dl className={s.pledgeReceipt} aria-hidden="true">
      <div className={`${s.pledgeReceiptRow} ${s.pledgeReceiptTotal}`}>
        <dt className={s.pledgeReceiptLabel}>{COPY.receiptYouPledge}</dt>
        <dd className={s.pledgeReceiptValue}>
          <TextBone text="$25.00" />
        </dd>
      </div>
      <div className={s.pledgeReceiptRow}>
        <dt className={s.pledgeReceiptLabel}>
          {COPY.receiptEarmark} <TextBone text={PULSE_CAUSE} />
        </dt>
        <dd className={s.pledgeReceiptValue}>
          <TextBone text="$23.75" />
        </dd>
      </div>
      <div className={s.pledgeReceiptRow}>
        <dt className={s.pledgeReceiptLabel}>
          {COPY.receiptFee}
          <InfoIconPulse size={14} />
        </dt>
        <dd className={s.pledgeReceiptValue}>
          <TextBone text="$1.25" />
        </dd>
      </div>
    </dl>
  );
}
