import Image from "next/image";
import type { CSSProperties } from "react";
import { ArrowUpRight, HeartHandshake, Maximize2, Sparkles } from "lucide-react";
import { raisingForOf, type RaisingForBacker, type RaisingForCause } from "@/constants/raisingFor";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { formatCents } from "@/lib/pledging/shared";
import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { RaisingForSheet } from "./RaisingForSheet";
import s from "./raisingFor.module.css";

/**
 * "Raising for" — the show's causes, under the hero and above the first section (the spin).
 * The list is the hardcoded registry in `constants/raisingFor.ts`; a show without one draws
 * nothing, and a `simulated` one (made-up pledge figures and backers) never draws on production.
 *
 * Each card shows what the cause has raised against its goal, its backers' faces and a ticker of
 * the latest pledges; tapping it opens the cause (`RaisingForSheet`). Below `lg` the cards are a
 * swipeable row (the row scrolls, never the page); at `lg` they sit in one line.
 *
 * Every image skips `/_next/image` (`unoptimized`): org art is self-hosted and pre-sized, faces
 * are small already, and the strip draws ~40 of them above the fold, against the optimizer's
 * per-visitor firewall budget.
 */

const PRODUCTION_HOSTS = new Set(["dlogos.xyz", "www.dlogos.xyz"]);
const TICKER_ROWS = 5;

export function RaisingFor({ podcastSlug }: { podcastSlug: string }) {
  const show = raisingForOf(podcastSlug);
  if (!show || show.causes.length === 0) return null;
  if (show.simulated && PRODUCTION_HOSTS.has(DEPLOYMENT_HOSTNAME ?? "dlogos.xyz")) return null;

  const { causes } = show;
  const raised = causes.reduce((sum, c) => sum + c.raisedCents, 0);
  const backers = causes.reduce((sum, c) => sum + c.backerCount, 0);
  // The crowd: each cause's newest backer, then each one's second newest.
  const crowd = [0, 1].flatMap((i) => causes.map((c) => c.backers[i]).filter(Boolean)).slice(0, 6);

  return (
    <section aria-labelledby="raising-for-title" className={s.section}>
      <div className={s.head}>
        <div>
          <p className={s.eyebrow}>
            <HeartHandshake aria-hidden />
            Raising for {causes.length} causes
          </p>
          <h2 id="raising-for-title" className={s.title}>
            <span className={s.titleAmount}>{formatCents(raised)}</span> <span className={s.titleRest}>pledged by fans</span>
          </h2>
        </div>
        <div className={s.crowd}>
          <span className={s.crowdFaces} aria-hidden>
            {crowd.map((b) => (
              <Face key={b.name} backer={b} size="md" />
            ))}
          </span>
          <span className={s.crowdCount}>
            <strong>{backers.toLocaleString("en-US")}</strong> backers
          </span>
        </div>
      </div>
      <ul className={s.row} style={{ "--rf-count": causes.length } as CSSProperties}>
        {causes.map((cause, i) => (
          <li key={cause.url} className={s.item}>
            <RaisingForSheet label={`About ${cause.name}`} preview={<CauseCard cause={cause} index={i} />}>
              <CauseDetail cause={cause} />
            </RaisingForSheet>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Face({ backer, size }: { backer: RaisingForBacker; size: "xs" | "sm" | "md" }) {
  return <HexagonVoterAvatar src={backer.photo} initials={twoInitials(backer.name)} size={size} unoptimized />;
}

/** "Maya C." */
function shortName(name: string): string {
  const [first, ...rest] = name.split(" ");
  const last = rest.at(-1);
  return last ? `${first} ${last[0]}.` : first;
}

/** "30m" / "2h" / "3d"; `long` adds "ago". */
function ago(hours: number, long = true): string {
  const short =
    hours < 1 ? `${Math.max(1, Math.round(hours * 60))}m` : hours < 24 ? `${Math.round(hours)}h` : `${Math.round(hours / 24)}d`;
  return long ? `${short} ago` : short;
}

const percentOf = (cause: RaisingForCause) => Math.min(100, Math.round((cause.raisedCents / cause.goalCents) * 100));

/** "$25k" for a goal; exact for anything that isn't whole thousands. */
function compactGoal(cents: number): string {
  const dollars = cents / 100;
  return dollars % 1000 === 0 ? `$${dollars / 1000}k` : formatCents(cents);
}

/** The cover window: the photo (or the brand plate), shaded at the foot for what sits on it. Spans only: it sits inside a <button>. */
function Cover({ cause, className, children }: { cause: RaisingForCause; className: string; children: React.ReactNode }) {
  return (
    <span className={className} style={cause.cover ? undefined : { background: cause.plate }}>
      {cause.cover ? (
        <Image src={cause.cover} alt="" fill unoptimized sizes="(min-width: 1024px) 240px, 80vw" className={s.coverImg} />
      ) : (
        <span className={s.plateMark}>
          <Image src={cause.logo} alt="" fill unoptimized sizes="64px" style={{ objectFit: "contain", padding: 6 }} />
        </span>
      )}
      <span className={s.shade} aria-hidden />
      {children}
    </span>
  );
}

function Logo({ cause, className }: { cause: RaisingForCause; className: string }) {
  return (
    <span className={className} aria-hidden>
      <Image src={cause.logo} alt="" fill unoptimized sizes="52px" style={{ objectFit: "cover" }} />
    </span>
  );
}

function CauseCard({ cause, index }: { cause: RaisingForCause; index: number }) {
  const pct = percentOf(cause);
  const ticker = cause.backers.slice(0, TICKER_ROWS);
  return (
    <span className={s.card}>
      <Cover cause={cause} className={s.cover}>
        <span className={s.coverFoot}>
          <Logo cause={cause} className={s.logo} />
          <span className={s.orgName}>{cause.name}</span>
        </span>
        <span className={s.more} aria-hidden>
          <Maximize2 /> More
        </span>
      </Cover>
      <span className={s.body}>
        <span className={s.amountLine}>
          <span className={s.amount}>{formatCents(cause.raisedCents)}</span>
          <span className={s.goal}>of {compactGoal(cause.goalCents)}</span>
        </span>
        <span className={s.bar} aria-hidden>
          <span className={s.barFill} style={{ width: `${pct}%` }} />
        </span>
        <span className={s.meta}>
          <span className={s.metaFaces}>
            <span className={s.faces} aria-hidden>
              {cause.backers.slice(0, 3).map((b) => (
                <Face key={b.name} backer={b} size="xs" />
              ))}
            </span>
            <span>{cause.backerCount} backers</span>
          </span>
          <span className={s.pct}>{pct}%</span>
        </span>
        {ticker.length === TICKER_ROWS ? (
          <span className={s.ticker} aria-hidden>
            <span className={s.tickerWindow}>
              {/* Offset per card so the five tickers don't move in unison. */}
              <span className={s.track} style={{ "--rf-delay": `${-index * 2.3}s` } as CSSProperties}>
                {[...ticker, ticker[0]].map((b, i) => (
                  <Tick key={`${b.name}-${i}`} backer={b} />
                ))}
              </span>
            </span>
          </span>
        ) : null}
      </span>
    </span>
  );
}

function Tick({ backer }: { backer: RaisingForBacker }) {
  return (
    <span className={s.tick}>
      <Face backer={backer} size="xs" />
      <span className={s.tickText}>
        <strong>{shortName(backer.name)}</strong> <span className={s.tickAmount}>+{formatCents(backer.amountCents)}</span>
      </span>
      <span className={s.tickAgo}>{ago(backer.hoursAgo, false)}</span>
    </span>
  );
}

/** The sheet body: the cause in full. */
function CauseDetail({ cause }: { cause: RaisingForCause }) {
  const pct = percentOf(cause);
  return (
    <>
      <Cover cause={cause} className={s.sheetCover}>
        <span className={s.sheetFoot}>
          <Logo cause={cause} className={s.sheetLogo} />
          <span>
            <span className={s.sheetName}>{cause.name}</span>
            <span className={s.sheetDomain}>{cause.domain}</span>
          </span>
        </span>
      </Cover>
      <div className={s.sheetBody}>
        <p className={s.why}>
          <Sparkles aria-hidden />
          <span>
            <span className={s.whyLabel}>Why it&apos;s here</span>
            {cause.whyHere}
          </span>
        </p>
        <div>
          <div className={s.stats}>
            <Stat value={formatCents(cause.raisedCents)} label="raised" gold />
            <Stat value={cause.backerCount.toLocaleString("en-US")} label="backers" />
            <Stat value={formatCents(Math.round(cause.raisedCents / cause.backerCount / 100) * 100)} label="avg pledge" />
          </div>
          <div className={s.progressLine}>
            <span>{pct}% of the goal</span>
            <span>{formatCents(cause.goalCents)} goal</span>
          </div>
          <span className={s.bar} aria-hidden style={{ marginTop: 6 }}>
            <span className={s.barFill} style={{ width: `${pct}%` }} />
          </span>
        </div>
        <div>
          <h3 className={s.h3}>About</h3>
          <p className={s.about}>{cause.about}</p>
        </div>
        <div>
          <h3 className={s.h3}>Latest backers</h3>
          <ol className={s.backers}>
            {cause.backers.map((b) => (
              <li key={b.name} className={s.backerRow}>
                <Face backer={b} size="md" />
                <span className={s.backerName}>
                  {b.name}
                  <span className={s.backerAgo}>{ago(b.hoursAgo)}</span>
                </span>
                <span className={s.backerAmount}>{formatCents(b.amountCents)}</span>
              </li>
            ))}
          </ol>
        </div>
        <a className={s.visit} href={cause.url} target="_blank" rel="noopener noreferrer">
          Visit {cause.domain} <ArrowUpRight aria-hidden />
        </a>
      </div>
    </>
  );
}

function Stat({ value, label, gold = false }: { value: string; label: string; gold?: boolean }) {
  return (
    <span className={s.stat}>
      <span className={`${s.statValue} ${gold ? s.statValueGold : ""}`}>{value}</span>
      <span className={s.statLabel}>{label}</span>
    </span>
  );
}
