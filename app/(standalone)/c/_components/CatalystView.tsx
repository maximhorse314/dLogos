import type { CSSProperties, ReactNode } from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ArrowRight, BadgeCheck, Check, Link2, Sparkles } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import { SvgDefs } from "@/app/_shared/primitives/SvgDefs";
import { FanStack } from "@/app/_shared/primitives/FanStack";
import { firstNameOf } from "@/lib/catalysts/copy";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { CatalystNomination, CatalystOtherNomination, CatalystPageHead, CatalystPerson } from "@/services/catalysts";
import type { CatalystModel } from "../_lib/render";
import { ClaimBar } from "./islands/ClaimBar";
import { OutreachBar } from "./islands/OutreachBar";
import { PrepareCard, type PrepareCardProps } from "./islands/PrepareCard";
import s from "./catalyst.module.css";

/**
 * The catalyst page, design C ("The card"): a foil-edged catalyst card that tilts and
 * catches the light, holding the person, their own words, the nomination and its live
 * count. The same card is their share card (the registry's `nomination.catalyst-card`, the page's og:image).
 * Server-rendered; the action bar is the only island. The hero (`CatalystHero`) renders from the
 * page's head read, the "Also from" list (`MoreNominations`) from its own (docs/routes/catalyst-claim.md).
 *
 * Four voices, one layout. `mode` decides the words:
 *   invite  the person arrived on our `?claim` link and does not champion it yet: speak to them
 *   owner   they champion it and are signed in: their page
 *   claimed someone else looking at a championed page
 *   public  someone else looking at an invited page they have not championed
 *
 * The act is "champion it" everywhere a person reads it; the code calls it a claim.
 */
export type CatalystMode = "invite" | "owner" | "claimed" | "public";

const nf = (n: number) => n.toLocaleString("en-US");
const peopleOf = (n: number) => `${nf(n)} ${n === 1 ? "person" : "people"}`;

function shortDate(iso: string | null, withYear: boolean): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/**
 * A count that runs up from 0 when the page paints, in CSS alone (an animated registered
 * integer drawn through a counter), so it works before the page's JS loads and needs no
 * island. The real figure sits beside it for screen readers and anyone without CSS. A
 * counter cannot draw the thousands comma, so 1,000 and up stay still.
 */
function CountUp({ value }: { value: number }) {
  const text = nf(value);
  if (value <= 0 || value >= 1000) return <>{text}</>;
  return (
    <span className={s.count} style={{ "--catalyst-count-to": String(value) } as CSSProperties}>
      <span className={s.srOnly}>{text}</span>
      <span className={s.countRun} aria-hidden />
    </span>
  );
}

function RingMark({ name, imageUrl, size, tone }: { name: string; imageUrl: string | null; size: number; tone: "teal" | "gold" }) {
  const src = resolveAvatarSrc(imageUrl);
  return (
    <span className={`${s.ring} ${tone === "teal" ? s.ringTeal : s.ringGold}`}>
      <span className={s.ringGap} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
        <span className={s.initials} aria-hidden>
          {twoInitials(name)}
        </span>
        {src && <AvatarPhoto src={src} alt="" width={size * 2} height={size * 2} className={s.photo} />}
      </span>
    </span>
  );
}

function ShowPlate({ name, imageUrl, size }: { name: string; imageUrl: string | null; size: number }) {
  const src = resolveAvatarSrc(imageUrl);
  return (
    <span className={s.plate}>
      <span className={s.plateGap} style={{ width: size, height: size, fontSize: Math.round(size * 0.32) }}>
        <span className={s.initials} aria-hidden>
          {twoInitials(name)}
        </span>
        {src && <AvatarPhoto src={src} alt="" width={size * 2} height={size * 2} className={s.photo} />}
      </span>
    </span>
  );
}

/** What they brought is the point of a championed card; before that a zero is just noise. */
const showsBrought = (n: CatalystNomination, mode: CatalystMode) =>
  !!n.refCode && (mode === "owner" || mode === "claimed" || n.broughtCount > 0);

/** The card: the person, their words, the nomination and its live count. */
function CatalystCard({ person, n, mode }: { person: CatalystPerson; n: CatalystNomination; mode: CatalystMode }) {
  const first = firstNameOf(person.name, person.handle);
  const asked = n.post ? shortDate(n.post.postedAt, false) : null;
  const brought = showsBrought(n, mode);
  return (
    <div className={s.cardStage}>
      <article className={s.card} aria-label={`Catalyst card for ${person.name}`}>
        <div className={s.cardIn}>
          <div className={s.cardTop}>
            <span>Catalyst</span>
            <em aria-label={`Number ${n.catalystNumber} on this nomination`}>No. {String(n.catalystNumber).padStart(3, "0")}</em>
          </div>
          <div className={s.cardFace}>
            <RingMark name={person.name} imageUrl={person.imageUrl} size={66} tone="teal" />
            <div className={s.cardWho}>
              <b>{person.name}</b>
              {person.handle && <i>{person.handle}</i>}
            </div>
          </div>
          {n.post && (
            <blockquote className={s.cardQuote} cite={n.post.url}>
              {/* Upright: Author's italic draws its double quote marks as single ticks. */}
              <span className={s.qMark} aria-hidden>
                &ldquo;
              </span>
              {n.post.text}
              <span className={s.qMark} aria-hidden>
                &rdquo;
              </span>
            </blockquote>
          )}
          <div className={s.cardRule} aria-hidden />
          <SiteLink className={s.cardPair} href={n.nominationPath}>
            <RingMark name={n.nominee.name} imageUrl={n.nominee.imageUrl} size={34} tone="gold" />
            <BlinkerArrow size="sm" />
            <ShowPlate name={n.podcast.name} imageUrl={n.podcast.imageUrl} size={30} />
            <span className={s.cardPairText}>
              <b>{n.nominee.name}</b>
              <span>on {n.podcast.name}</span>
            </span>
          </SiteLink>
          <div className={`${s.cardStats} ${asked ? s.cardStats3 : ""}`}>
            <div>
              <b>
                <CountUp value={n.voteCount} />
              </b>
              <span>{n.voteCount === 1 ? "vote" : "votes"}</span>
            </div>
            {brought ? (
              <div>
                <b className={s.teal}>{nf(n.broughtCount)}</b>
                <span>via {first}</span>
              </div>
            ) : (
              <div>
                <b>{nf(n.fanTopicCount)}</b>
                <span>{n.fanTopicCount === 1 ? "question" : "questions"}</span>
              </div>
            )}
            {asked && (
              <div>
                <b>{asked}</b>
                <span>asked</span>
              </div>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

/** Under the card: who voted lately, the week's count and the next goal. */
function Momentum({ n }: { n: CatalystNomination }) {
  const fill = n.goal > 0 ? Math.min(100, (n.voteCount / n.goal) * 100) : 0;
  return (
    <div className={s.momentum}>
      {(n.recentVoters.length > 0 || n.votesThisWeek > 0) && (
        <div className={s.momentumRow}>
          {n.recentVoters.length > 0 && (
            <FanStack
              fans={n.recentVoters.map((v) => ({ name: v.name || "A fan", imageUrl: v.imageUrl }))}
              size={26}
              max={5}
              gapColor="#0b0816"
              ariaLabel="Recent voters"
            />
          )}
          {n.votesThisWeek > 0 && (
            <span>
              <b>+{nf(n.votesThisWeek)}</b> this week
            </span>
          )}
        </div>
      )}
      <div className={s.goalRow}>
        <span>Next goal</span>
        <b>
          {nf(n.voteCount)} / {nf(n.goal)}
        </b>
      </div>
      <div
        className={s.bar}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={n.goal}
        aria-valuenow={n.voteCount}
        aria-label="Votes toward the next goal"
      >
        <span className={s.barFill} style={{ width: `${fill}%` }} />
      </div>
      <div className={s.momentumLinks}>
        <SiteLink href={n.nominationPath}>
          See the nomination <ArrowRight aria-hidden />
        </SiteLink>
        {n.post && (
          <a href={n.post.url} target="_blank" rel="noopener noreferrer">
            Their post on X
          </a>
        )}
      </div>
    </div>
  );
}

/**
 * The words beside the card. Every claim in them is a fact the page holds: "you started
 * this" only with their post on it, "agree" only about people who voted, "counts toward"
 * only when their link carries a rally code.
 */
function Hero({ person, lead, mode }: { person: CatalystPerson; lead: CatalystNomination; mode: CatalystMode }) {
  const handle = person.handle ?? person.name;
  const first = firstNameOf(person.name, handle);
  const votes = lead.voteCount;
  const countsToward = !!lead.refCode;

  let eyebrow: ReactNode;
  let h1: ReactNode;
  let lede: ReactNode;

  if (mode === "invite") {
    eyebrow = lead.post ? "You started this" : "You're invited";
    h1 = (
      <>
        <span className={s.handle}>{handle}</span>, this card is yours.
      </>
    );
    lede = (
      <>
        Champion it and your name goes on the nomination. It&apos;s your share card too, and the count on it keeps
        climbing.
      </>
    );
  } else if (mode === "owner") {
    eyebrow = (
      <>
        <BadgeCheck aria-hidden /> Champion
      </>
    );
    h1 = (
      <>
        <span className={s.handle}>{handle}</span>, your name is on it.
      </>
    );
    lede =
      lead.broughtCount > 0 ? (
        <>
          Every vote through your link counts toward you. <b>{nf(lead.broughtCount)}</b> so far.
        </>
      ) : (
        <>Share your card. Every vote through your link counts toward you.</>
      );
  } else {
    eyebrow =
      mode === "claimed" ? (
        <>
          <BadgeCheck aria-hidden /> Catalyst
        </>
      ) : (
        "Catalyst"
      );
    h1 = (
      <>
        <span className={s.handle}>{handle}</span> {lead.post ? "asked for this." : "is championing this."}
      </>
    );
    lede =
      votes > 0 ? (
        <>
          <b>{peopleOf(votes)}</b> {votes === 1 ? "agrees" : "agree"}.
          {countsToward ? ` Vote here and it counts toward ${first}.` : " Add your vote."}
        </>
      ) : (
        <>Be the first to vote.{countsToward ? ` It counts toward ${first}.` : ""}</>
      );
  }

  return (
    <header className={s.hero}>
      <div className={s.eyebrow}>{eyebrow}</div>
      <h1 className={s.h1}>{h1}</h1>
      <p className={s.lede}>{lede}</p>
    </header>
  );
}

function WhatYouGet({ person }: { person: CatalystPerson }) {
  const handle = person.handle ?? person.name;
  const src = resolveAvatarSrc(person.imageUrl);
  return (
    <section className={s.gets} aria-labelledby="champion-gets">
      <h2 id="champion-gets" className={s.secTitle}>
        Champion it and
      </h2>
      <div className={s.getList}>
        <div className={s.get}>
          <span className={s.getIcon}>
            <Check aria-hidden />
          </span>
          <div>
            <b>Your name goes on it</b>
            <p>Everyone who opens the nomination sees it under the title:</p>
            <span className={s.champChip}>
              <span className={s.champChipFace}>
                <span className={s.initials} aria-hidden>
                  {twoInitials(person.name)}
                </span>
                {src && <AvatarPhoto src={src} alt="" width={44} height={44} className={s.photo} />}
              </span>
              Championed by <em>{handle}</em>
            </span>
          </div>
        </div>
        <div className={s.get}>
          <span className={s.getIcon}>
            <Link2 aria-hidden />
          </span>
          <div>
            <b>Your link, your count</b>
            <p>Every vote through your link counts toward you, live on this card.</p>
          </div>
        </div>
        <div className={s.get}>
          <span className={s.getIcon}>
            <Sparkles aria-hidden />
          </span>
          <div>
            <b>Your card</b>
            <p>This card is your share card. Post it, and the votes it brings count toward you.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** "Also from <first>": their other nominations on the page, each with its vote count. */
export function MoreNominations({ firstName, rest }: { firstName: string; rest: CatalystOtherNomination[] }) {
  if (rest.length === 0) return null;
  return (
    <section className={s.sec} aria-labelledby="also" {...skeletonTarget("catalyst-others")}>
      <h2 id="also" className={s.secTitle}>
        Also from {firstName}
      </h2>
      <div className={s.more}>
        {rest.map((n) => (
          <SiteLink key={n.catalystId} className={s.moreRow} href={n.nominationPath}>
            <RingMark name={n.nominee.name} imageUrl={n.nominee.imageUrl} size={36} tone="gold" />
            <ShowPlate name={n.podcast.name} imageUrl={n.podcast.imageUrl} size={32} />
            <span className={s.moreText}>
              <b>{n.nominee.name}</b> <span>on</span> <b>{n.podcast.name}</b>
              <br />
              <span>
                {nf(n.voteCount)} {n.voteCount === 1 ? "vote" : "votes"}
              </span>
            </span>
          </SiteLink>
        ))}
      </div>
    </section>
  );
}

/** The dark stage and the top bar every state of the page shares (its skeleton too). */
export function Stage({ children, live = true }: { children: ReactNode; live?: boolean }) {
  return (
    // `dark`: the stage is always dark, so shared pieces (the gold arrow, the fan stack)
    // take their dark colours here whatever the site theme is.
    <main className={`${s.root} dark`}>
      {/* The arrow's chevron is a <symbol>, and a symbol only resolves inside an <svg>. */}
      <SvgDefs />
      <div className={s.shell}>
        <div className={s.top}>
          <SiteLink className={s.logo} href="/">
            {/* eslint-disable-next-line @next/next/no-img-element -- the site mark, as on /links */}
            <img src="/dLogos_logo.svg" width={22} height={22} alt="" />
            dLogos
          </SiteLink>
          {live && <span className={s.live}>Live</span>}
        </div>
        {children}
      </div>
    </main>
  );
}

/**
 * An admin on an invite link for someone with no card on that nomination yet (most often
 * the link with its handle swapped): their card is made, then the page reloads into it.
 */
export function CatalystPreparing(props: PrepareCardProps) {
  return (
    <Stage live={false}>
      <PrepareCard {...props} />
    </Stage>
  );
}

/**
 * The page under the top bar, from its head read and model: the admin asides (viewer only), the card
 * and its words, then `others` (the "Also from" list, or its boundary) and the fine print.
 */
export function CatalystHero({ head, model, others }: { head: CatalystPageHead; model: CatalystModel; others: ReactNode }) {
  const { person, lead } = head;
  const { mode, bar, outreach, previewOf } = model;
  const handle = person.handle ?? person.name;
  return (
    <>
      {outreach && <OutreachBar {...outreach} />}
      {previewOf && (
        <aside className={s.outreach} aria-label="Preview, admins only">
          <div className={s.outreachHead}>
            <b>Preview</b>
            <span>admins only</span>
          </div>
          <p className={s.outreachText}>
            What {previewOf.handle} sees right after championing it with X. Nobody signed in and nothing changed.
          </p>
          <p className={s.outreachHint}>
            <SiteLink href={previewOf.backHref}>Back to the invite</SiteLink>
          </p>
        </aside>
      )}

      <div className={s.layout} {...skeletonTarget("catalyst-hero")}>
        <div className={s.left}>
          <CatalystCard person={person} n={lead} mode={mode} />
          <Momentum n={lead} />
        </div>
        <div className={s.right}>
          <Hero person={person} lead={lead} mode={mode} />
          <ClaimBar {...bar} />
          {(mode === "invite" || mode === "public") && <WhatYouGet person={person} />}
        </div>
      </div>

      {others}

      <section className={s.sec}>
        {mode === "invite" ? (
          <p className={s.fine}>
            Not {handle}? <SiteLink href={bar.voteHref}>Vote for this instead</SiteLink>
            {lead.refCode ? ", and it counts toward them." : "."}
          </p>
        ) : (
          <p className={s.fine}>
            On dLogos, fans nominate the guests they want on the shows they listen to. <SiteLink href="/about-us">How it works</SiteLink>
          </p>
        )}
      </section>
    </>
  );
}
