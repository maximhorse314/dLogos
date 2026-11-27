/**
 * In-card product demos for the Why section. Each panel renders real prod
 * numbers from ./data inside the delphi-cloned design system: no invented
 * counts, no invented people.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Check,
  HelpCircle,
  Lightbulb,
  MessageSquare,
  Mic,
  Users,
} from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { NOMINEES, WALL_SHOWS } from "./data";
import type { Nominee, WallShow } from "./data";
import { artThumb, img, useReveal, useRotator, useScramble } from "./hooks";
import { formatVotes, hostBoard, plural } from "./logic";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { useLandingData } from "./landingData";

function nominee(handle: string): Nominee {
  const found = NOMINEES.find((n) => n.handle === handle);
  if (!found) throw new Error(`nominee "${handle}" missing from data.ts`);
  return found;
}

/** The show record carries the prod-wide totals the studio teaser quotes. */
function wallShow(name: string): WallShow {
  const found = WALL_SHOWS.find((show) => show.name === name);
  if (!found) throw new Error(`show "${name}" missing from WALL_SHOWS`);
  return found;
}

const RICHARD = nominee("richardheartwin");
const LILY = nominee("lily4liberty");
const SAYLOR = nominee("saylor");

/* ── Omni-channel demand ──────────────────────────────────────────── */

interface StatChipProps {
  name: string;
  votes: number;
  inView: boolean;
}

function StatChip({ name, votes, inView }: StatChipProps) {
  const display = useScramble(votes, inView);
  return (
    <div className={s.statChip}>
      <div className={s.statChipValue}>
        {display}
        {/* Singular matters here: this tally can legitimately show a 1. */}
        <sub> {plural("vote", votes)}</sub>
      </div>
      <div className={s.statChipLabel}>{name}</div>
    </div>
  );
}

/**
 * The tally deliberately shows a show OTHER than The Joe Rogan Experience,
 * which the card to the right already uses: two cards quoting one podcast
 * reads as one example, not two.
 *
 * Counts are real, pulled from prod on 2026-08-03, and they are small. That
 * is the honest state of this nomination page and the card's claim holds at
 * any magnitude: the point is that the ask has one address and one public
 * number, not that the number is large.
 */
const TALLY_SHOW = {
  name: "Call Her Daddy",
  artwork:
    "https://image.simplecastcdn.com/images/8436e3c1-2479-4466-ac48-fa58259960bb/332db50f-ffde-4cac-9096-536fc9b28683/3000x3000/sxm-cover-call-her-daddy-r2025-3000x3000-final.jpg?aid=rss_feed",
  nominations: 7,
  top: [
    { name: "Kim Kardashian", votes: 3 },
    { name: "Taylor Swift", votes: 2 },
    { name: "Ben Shapiro", votes: 1 },
  ],
};

/**
 * Same six platforms the /podcasters page uses, in the same order, so the two
 * surfaces make the same claim with the same marks.
 */
const DEMAND_PLATFORMS = [
  { variant: "x", label: "X" },
  { variant: "tiktok", label: "TikTok" },
  { variant: "discord", label: "Discord" },
  { variant: "instagram", label: "Instagram" },
  { variant: "reddit", label: "Reddit" },
  { variant: "youtube", label: "YouTube" },
];

/**
 * The ask happens in six places and is countable in none of them. The marks
 * wire down into the front-page tally, which is the one place the same demand
 * carries a number. The counting claim stays on the tally, not on the marks:
 * these votes are signatures cast on dLogos, not scraped off those platforms.
 */
export function OmniDemandDemo() {
  const [ref, inView] = useReveal<HTMLDivElement>();
  const { wallShows, showTopSpeakers } = useLandingData();
  const liveShow = wallShows.find((show) => show.name === TALLY_SHOW.name)
    ?? wallShows.find((show) => show.name !== "The Joe Rogan Experience");
  const liveTop = liveShow ? showTopSpeakers[liveShow.slug] ?? [] : [];
  const tallyShow = liveShow && liveTop.length > 0
    ? {
        name: liveShow.name,
        artwork: liveShow.imageUrl,
        nominations: liveShow.nominations,
        top: liveTop,
      }
    : TALLY_SHOW;
  return (
    <div ref={ref} className={s.demandFunnel}>
      <div className={s.demandRow}>
        {DEMAND_PLATFORMS.map((platform) => (
          <div
            key={platform.variant}
            className={s.demandTile}
            role="img"
            aria-label={platform.label}
          >
            <Icon variant={platform.variant} aria-hidden="true" focusable="false" />
          </div>
        ))}
      </div>
      <div className={s.demandWires} aria-hidden="true">
        <div className={s.demandStems}>
          {DEMAND_PLATFORMS.map((platform) => (
            <span key={platform.variant} className={s.demandStem} />
          ))}
        </div>
        <div className={s.demandRail} />
        <div className={s.demandDrop} />
      </div>
      <div className={s.tallyPanel}>
        <div className={s.microLabel}>Who fans want on the pod</div>
        <div className={s.tallyHeadline}>
          <span className={s.tallyArtFrame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={s.tallyArt}
              src={artThumb(tallyShow.artwork, 128)}
              alt=""
              decoding="async"
              loading="lazy"
            />
          </span>
          <span className={s.tallyName}>{tallyShow.name}</span>
          <span className={s.tallyDelta}>{tallyShow.nominations} nominations</span>
        </div>
        <div className={s.statChipRow}>
          {tallyShow.top.slice(0, 3).map((n) => (
            <StatChip key={n.name} name={n.name} votes={n.votes} inView={inView} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Topics chat ──────────────────────────────────────────────────── */

/* ── Orbit ────────────────────────────────────────────────────────── */

/**
 * The orbit is the market in one frame: a show in the centre, the people its
 * audience is asking for riding the rings around it, and the show swapping
 * every few seconds so the page shows range instead of one case study.
 *
 * Geometry (unchanged from the ring build): a full-size invisible TRACK per
 * ring spins continuously, a static SPOKE inside it rotates to each seat, and
 * the chip or face runs the exact inverse spin so it stays level the whole way
 * round. Ring 2 turns clockwise, ring 3 counter-clockwise.
 */
const ORBIT_ROTATE_MS = 7000;

/**
 * Seats on ring 2 (the faces) and ring 3 (the context chips). Riders are keyed
 * by SEAT rather than by whoever occupies it: each one counter-spins with its
 * own animation, so remounting on a carousel swap would restart that animation
 * against a track that never stopped, and the rider would sit visibly tilted.
 */
const FACE_ANGLES = [-118, -34, 46, 132];
/* Three seats, evenly spaced. The board chips sit at the two upper seats
   because that arc is the one fully inside the stage; the count takes the
   lower seat. */
const CHIP_SEATS = [-90, 30, 150];

const RING_CLASS: Record<number, string> = { 1: s.ringSize1, 2: s.ringSize2, 3: s.ringSize3 };

export function OrbitDemo() {
  const { orbitPods } = useLandingData();
  const podIndex = useRotator(orbitPods.length, ORBIT_ROTATE_MS);
  const pod = orbitPods[podIndex];
  const faces = pod.speakers.slice(0, FACE_ANGLES.length);

  /* What rides the outer ring: the two things fans actually file — a topic and
     a question — and one count. Counts alone made the orbit read as a scoreboard;
     the point of the section is that demand arrives as CONTENT, not just a
     number. Topic/question wording per show lives in data.ts, which marks which
     rows are real prod rows and which are illustrative. */
  const chips = [
    { icon: MessageSquare, angle: CHIP_SEATS[0], label: pod.board[0].label },
    { icon: HelpCircle, angle: CHIP_SEATS[1], label: pod.board[1].label },
    { icon: Users, angle: CHIP_SEATS[2], label: `${pod.nominations.toLocaleString("en-US")} nominations` },
  ];

  return (
    <div className={s.orbitStage}>
      {[1, 2, 3].map((ring) => (
        <div key={ring} className={`${s.orbitRing} ${RING_CLASS[ring]}`} />
      ))}

      {/* Centre: the show, swapped on the same beat as its people. */}
      <div className={s.orbitCenter}>
        <div className={s.orbitCenterInner}>
          <img
            key={pod.slug}
            className={s.orbitCenterImg}
            src={artThumb(pod.imageUrl, 480)}
            alt={`${pod.name} artwork`}
          />
        </div>
      </div>

      {/* Ring 2, clockwise: the show's most-backed nominees. */}
      <div
        className={`${s.orbitTrack} ${RING_CLASS[2]} ${s.spinCW}`}
        style={{ "--spin": "56s", "--phase0": "18deg" } as React.CSSProperties}
      >
        {FACE_ANGLES.map((angle, i) => {
          // Every seat stays mounted even when a show has fewer nominees to
          // put in it: unmounting one would restart its counter-spin against a
          // track that never stopped, and it would ride visibly tilted.
          const speaker = faces[i];
          return (
            <div
              key={`face-seat-${i}`}
              className={s.orbitSpoke}
              style={{ "--angle": `${angle}deg` } as React.CSSProperties}
            >
              <div
                className={`${s.orbitFace} ${s.chipLevelCW} ${speaker ? "" : s.orbitFaceEmpty}`}
              >
                {speaker && (
                  <Link
                    href={speaker.href}
                    className={s.orbitFaceLink}
                    aria-label={`${speaker.name}, ${speaker.votes.toLocaleString("en-US")} votes for ${pod.name}`}
                  >
                    <img src={img(speaker.imageUrl)} alt="" />
                    {/* Reveals on hover and on keyboard focus, so the count is
                        reachable without a pointer. */}
                    <span className={s.orbitFaceCard} aria-hidden="true">
                      <span className={s.orbitFaceName}>{speaker.name}</span>
                      <span className={s.orbitFaceVotes}>
                        {speaker.votes.toLocaleString("en-US")}{" "}
                        {speaker.votes === 1 ? "vote" : "votes"}
                      </span>
                    </span>
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ring 3, counter-clockwise: what the show's board adds up to. */}
      <div
        className={`${s.orbitTrack} ${RING_CLASS[3]} ${s.spinCCW}`}
        style={{ "--spin": "72s", "--phase0": "-12deg" } as React.CSSProperties}
      >
        {chips.map((chip, i) => (
          <div
            key={`chip-seat-${i}`}
            className={s.orbitSpoke}
            style={{ "--angle": `${chip.angle}deg` } as React.CSSProperties}
          >
            <div className={`${s.orbitChip} ${s.chipLevelCCW}`}>
              <chip.icon size={15} />
              {chip.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Pledge insight ───────────────────────────────────────────────── */

/**
 * Delphi's signal-card anatomy: one large portrait circle flanked by two
 * smaller ones on a gentle arc, over a card deck whose next card peeks out
 * behind the top edge. Every 4.6s the deck deals the next real signal and the
 * portraits rotate with it, the featured nominee taking the large circle.
 */
interface InsightSlide {
  nominee: Nominee;
  line: React.ReactNode;
}

const INSIGHT_SLIDES: InsightSlide[] = [
  {
    nominee: RICHARD,
    line: (
      <>
        Boosts on <span className={s.insightKeyword}>Richard Heart × The Joe Rogan Experience</span>:
        $75 from 8 supporters
      </>
    ),
  },
  {
    nominee: LILY,
    line: (
      <>
        <span className={s.insightKeyword}>890 votes</span> stand behind Lily Tang Williams × The
        Joe Rogan Experience
      </>
    ),
  },
  {
    nominee: SAYLOR,
    line: (
      <>
        <span className={s.insightKeyword}>4 fan questions</span> wait on Michael Saylor × The Joe
        Rogan Experience
      </>
    ),
  },
];

/**
 * Face-focused crops for the real prod avatars. These are candid photos, not
 * studio portraits; each circle zooms to the face so the cluster reads as
 * cleanly as delphi's.
 */
const CLUSTER_CROPS: Record<string, React.CSSProperties> = {
  [RICHARD.handle]: { transform: "scale(1.85)", transformOrigin: "50% 44%" },
  [LILY.handle]: { transform: "scale(1.7)", transformOrigin: "50% 16%" },
  [SAYLOR.handle]: { transform: "scale(1.12)", transformOrigin: "50% 38%" },
};

/**
 * The conveyor: three FIXED avatar elements (never remounted) that glide
 * between the left / center / right slots as the deck advances, so each face
 * physically travels left -> center -> right. The wrapping face crosses back
 * behind the large center circle, which reads as circular motion.
 */
const SLOT_CLASS = [s.clusterCenter, s.clusterLeft, s.clusterRight];

export function PledgeInsightDemo() {
  const index = useRotator(INSIGHT_SLIDES.length, 4600);
  const active = INSIGHT_SLIDES[index];

  return (
    <div>
      <div className={s.clusterStage}>
        {INSIGHT_SLIDES.map((slide, i) => {
          // rel 0 = center, 1 = left (up next), 2 = right (just featured):
          // on advance the left face glides into center and center glides
          // right, so speakers flow left to right; the wrap crosses behind.
          const rel = (i - index + INSIGHT_SLIDES.length) % INSIGHT_SLIDES.length;
          return (
            <div key={slide.nominee.handle} className={`${s.clusterSlot} ${SLOT_CLASS[rel]}`}>
              <div className={s.clusterPhoto}>
                <img
                  src={img(slide.nominee.imageUrl)}
                  alt={slide.nominee.name}
                  style={CLUSTER_CROPS[slide.nominee.handle]}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className={s.insightDeck}>
        <div className={s.insightDeckBack} aria-hidden="true" />
        <div key={index} className={`${s.insightCard} ${s.insightCardSwap}`}>
          <div className={s.insightLabel}>
            <Lightbulb size={16} />
            Signal
          </div>
          <div className={s.insightText}>{active.line}</div>
        </div>
      </div>
    </div>
  );
}

/* ── Bookers ──────────────────────────────────────────────────────── */

/*
 * A teaser for the host side, not a screenshot of it: chrome, one tab strip,
 * three stats and the top three requests. Every figure is DERIVED from the
 * same prod nominations the rest of the page renders (hostBoard), so nothing
 * here can drift from the cards two sections up.
 */
const STUDIO_SHOW = wallShow(RICHARD.showName);
const STUDIO_BOARD = hostBoard(NOMINEES, STUDIO_SHOW, 3);
const STUDIO_TABS = ["Guest requests", "Fans", "Topics", "Episodes"];

/**
 * ILLUSTRATIVE, and the only figure on this page that is. dLogos records
 * nomination-page views nowhere yet, so there is no prod number to quote and
 * none is implied to exist: it reads as the shape of the stat a host would
 * see, next to three that are real. Delete it the day the metric is real, or
 * wire it to the real one.
 */
const ILLUSTRATIVE_IMPRESSIONS = "412K";

export function BookersDemo() {
  return (
    <div className={s.studio}>
      <div className={s.studioBar}>
        {/* A mic, not a real show's artwork. This panel is addressed to ANY
            podcaster ("Your show"), so wearing The Joe Rogan Experience's cover
            art read as a claim about Rogan's studio rather than an example. */}
        <span className={s.studioPlate}>
          <span className={s.studioPlateInner}>
            <Mic size={18} strokeWidth={1.6} aria-hidden="true" />
          </span>
        </span>
        <span className={s.studioShow}>Your show</span>
      </div>

      <div className={s.studioTabs}>
        {STUDIO_TABS.map((tab, i) => (
          <span key={tab} className={i === 0 ? `${s.studioTab} ${s.studioTabOn}` : s.studioTab}>
            {tab}
          </span>
        ))}
      </div>

      <div className={s.studioStats}>
        <div>
          <div className={s.studioStatN}>{STUDIO_BOARD.openNominations}</div>
          <div className={s.studioStatL}>open requests</div>
        </div>
        <div>
          <div className={s.studioStatN}>{formatVotes(STUDIO_BOARD.totalVotes)}</div>
          <div className={s.studioStatL}>votes behind them</div>
        </div>
        <div>
          <div className={s.studioStatN}>{ILLUSTRATIVE_IMPRESSIONS}</div>
          <div className={s.studioStatL}>impressions this month</div>
        </div>
      </div>

      <div className={s.studioRows}>
        {STUDIO_BOARD.rows.map((n, i) => (
          <div key={n.handle} className={s.studioRow}>
            <span className={s.studioRank}>{i + 1}</span>
            <span className={s.studioAvatar}>
              <span className={s.studioAvatarInner}>
                <img src={img(n.imageUrl)} alt="" loading="lazy" />
              </span>
            </span>
            <span className={s.studioName}>{n.name}</span>
            <span className={s.studioVotes}>
              {formatVotes(n.votes)} {plural("vote", n.votes)}
            </span>
            <span className={s.studioAction}>Reach out</span>
          </div>
        ))}
      </div>
    </div>
  );
}
