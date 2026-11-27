import Image from "next/image";
import type { ReactNode, Ref } from "react";
import { Check, HandCoins, HelpCircle, ListPlus, MessageSquare, Users, Zap } from "lucide-react";
import { X } from "@/components/ui/atoms/icons/components/X";
import { TikTok } from "@/components/ui/atoms/icons/components/TikTok";
import { Discord } from "@/components/ui/atoms/icons/components/Discord";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { Reddit } from "@/components/ui/atoms/icons/components/Reddit";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import s from "./landing.module.css";
import type { OrbitPod, RelatedItem, WallShow } from "@/lib/landing/data";
import { artThumb, img } from "@/lib/landing/imageUrls";
import { plural } from "@/lib/landing/logic";

/**
 * The "Why dLogos" cards' in-card demos (OmniDemand, Actions, Orbit), each as a pure view of one
 * moment. The server renders the first moment into the HTML; the `WhyDemos` islands render the
 * same views once their code loads and add the motion (a digit scramble on reveal, a travelling
 * highlight, a rotating orbit).
 */

/* ── Omni-channel demand ─────────────────────────────────────────── */

/** The show the demand funnel tallies. */
export interface Tally {
  name: string;
  artwork: string;
  nominations: number;
  top: { name: string; votes: number }[];
}

const TALLY_SHOW: Tally = {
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

/** The tallied show from the landing data: Call Her Daddy when it is live, else the first other show, else the fixture. */
export function tallyFor(wallShows: WallShow[], showTopSpeakers: Record<string, RelatedItem[]>): Tally {
  const liveShow = wallShows.find((show) => show.name === TALLY_SHOW.name) ?? wallShows.find((show) => show.name !== "The Joe Rogan Experience");
  const liveTop = liveShow ? showTopSpeakers[liveShow.slug] ?? [] : [];
  return liveShow && liveTop.length > 0
    ? { name: liveShow.name, artwork: liveShow.imageUrl, nominations: liveShow.nominations, top: liveTop.slice(0, 3).map(({ name, votes }) => ({ name, votes })) }
    : TALLY_SHOW;
}

/** A count before its scramble: every digit a zero. */
export function zeroed(votes: number): string {
  return votes.toLocaleString("en-US").replace(/\d/g, "0");
}

export function StatChipView({ name, votes, display }: { name: string; votes: number; display: string }) {
  return (
    <div className={s.statChip}>
      <div className={s.statChipValue}>
        {display}
        <sub> {plural("vote", votes)}</sub>
      </div>
      <div className={s.statChipLabel}>{name}</div>
    </div>
  );
}

/** The six platform marks, imported one by one (the `Icon` registry is ~55 kB of SVGs). */
const DEMAND_PLATFORMS = [
  { variant: "x", label: "X", Mark: X },
  { variant: "tiktok", label: "TikTok", Mark: TikTok },
  { variant: "discord", label: "Discord", Mark: Discord },
  { variant: "instagram", label: "Instagram", Mark: Instagram },
  { variant: "reddit", label: "Reddit", Mark: Reddit },
  { variant: "youtube", label: "YouTube", Mark: YouTube },
];

export function OmniDemandView({
  tally,
  ref,
  chip = (n) => <StatChipView key={n.name} name={n.name} votes={n.votes} display={zeroed(n.votes)} />,
}: {
  tally: Tally;
  ref?: Ref<HTMLDivElement>;
  /** One top nominee's chip; the island's scrambles its number. */
  chip?: (n: Tally["top"][number]) => ReactNode;
}) {
  return (
    <div ref={ref} className={s.demandFunnel}>
      <div className={s.demandRow}>
        {DEMAND_PLATFORMS.map((platform) => (
          <div key={platform.variant} className={s.demandTile} role="img" aria-label={platform.label}>
            <platform.Mark aria-hidden="true" focusable="false" />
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
            <ShowArtwork name={tally.name} src={artThumb(tally.artwork, 128)} width={64} className="rounded-[9px]" />
          </span>
          <span className={s.tallyName}>{tally.name}</span>
          <span className={s.tallyDelta}>{tally.nominations} nominations</span>
        </div>
        <div className={s.statChipRow}>{tally.top.slice(0, 3).map(chip)}</div>
      </div>
    </div>
  );
}

/* ── Actions ─────────────────────────────────────────────────────── */

export const ACTIONS = [
  { icon: Check, verb: "Vote" },
  { icon: MessageSquare, verb: "Shape the convo" },
  { icon: ListPlus, verb: "Suggest a topic" },
  { icon: HelpCircle, verb: "Ask a question" },
  { icon: Zap, verb: "Boost" },
  { icon: HandCoins, verb: "Pledge" },
];

export function ActionsView({ lit = -1, inView = false, ref }: { lit?: number; inView?: boolean; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={s.actionsPlate}>
      <div className={s.actionsHead}>
        <span className={s.actionsEyebrow}>One nomination page</span>
        <span className={s.actionsPair}>Michael Saylor × The Joe Rogan Experience</span>
      </div>
      <ul className={s.actionsGrid}>
        {ACTIONS.map((action, i) => (
          <li
            key={action.verb}
            className={`${s.actionCell} ${lit === i ? s.actionCellLit : ""} ${inView ? s.actionCellIn : ""}`}
            style={{ transitionDelay: `${i * 0.07}s` }}
          >
            <span className={s.actionIcon} aria-hidden="true">
              <action.icon size={16} />
            </span>
            <span className={s.actionVerb}>{action.verb}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Orbit ───────────────────────────────────────────────────────── */

const FACE_ANGLES = [-118, -34, 46, 132];
const CHIP_SEATS = [-90, 30, 150];
const RING_CLASS: Record<number, string> = { 1: s.ringSize1, 2: s.ringSize2, 3: s.ringSize3 };

export function OrbitView({ pod }: { pod: OrbitPod }) {
  const faces = pod.speakers.slice(0, FACE_ANGLES.length);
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

      <div className={s.orbitCenter}>
        <div className={s.orbitCenterInner}>
          <ShowArtwork
            key={pod.slug}
            name={pod.name}
            src={artThumb(pod.imageUrl, 480)}
            alt={`${pod.name} artwork`}
            width={240}
            className={`rounded-[12px] ${s.orbitCenterImg}`}
          />
        </div>
      </div>

      <div className={`${s.orbitTrack} ${RING_CLASS[2]} ${s.spinCW}`} style={{ "--spin": "56s", "--phase0": "18deg" } as React.CSSProperties}>
        {FACE_ANGLES.map((angle, i) => {
          const speaker = faces[i];
          return (
            <div key={`face-seat-${i}`} className={s.orbitSpoke} style={{ "--angle": `${angle}deg` } as React.CSSProperties}>
              <div className={`${s.orbitFace} ${s.chipLevelCW} ${speaker ? "" : s.orbitFaceEmpty}`}>
                {speaker && (
                  <SiteLink
                    href={speaker.href}
                    className={s.orbitFaceLink}
                    aria-label={`${speaker.name}, ${speaker.votes.toLocaleString("en-US")} votes for ${pod.name}`}
                  >
                    {img(speaker.imageUrl) && <Image src={img(speaker.imageUrl)} alt="" width={64} height={64} />}
                    <span className={s.orbitFaceCard} aria-hidden="true">
                      <span className={s.orbitFaceName}>{speaker.name}</span>
                      <span className={s.orbitFaceVotes}>
                        {speaker.votes.toLocaleString("en-US")} {speaker.votes === 1 ? "vote" : "votes"}
                      </span>
                    </span>
                  </SiteLink>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`${s.orbitTrack} ${RING_CLASS[3]} ${s.spinCCW}`} style={{ "--spin": "72s", "--phase0": "-12deg" } as React.CSSProperties}>
        {chips.map((chip, i) => (
          <div key={`chip-seat-${i}`} className={s.orbitSpoke} style={{ "--angle": `${chip.angle}deg` } as React.CSSProperties}>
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
