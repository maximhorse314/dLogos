"use client";

import React, { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { ChevronsRight } from "lucide-react";
import { Face, GOLD_RING, MysteryGlyph, VIOLET_PLATE, type WelcomeMark } from "./welcomeMarks";
import s from "./welcome.module.css";

/**
 * DJ THE ZEITGEIST, the welcome modal's mascot design (Brian, 2026-09-28).
 *
 * The character stands behind his deck with two records on it (Brian's third review: "two DJ
 * disks"): the guest's, with their face on a gold-ringed label since people are gold circles,
 * and the show's, with its art on a violet plate since shows are violet plates. Gold chevrons
 * between them point from the guest to the show, as in the classic design. On a podcast or
 * speaker page the half the fan picks is a record with a "?" on its label. He says one line,
 * which welcomeLogic.ts / pageWelcomeLogic.ts build from the page's own numbers.
 *
 * He nods along, his wand sparks, the stars twinkle and the chevrons sweep. The sound rings and
 * the records hold still, there are no waveforms, and the deck carries no gradient but the two
 * marks every person and show wear. All motion stops under reduced motion. Nothing waits on an
 * animation to become visible.
 *
 * The art is public/images/mascot/dj-zeitgeist.webp (480x377, transparent), cut from the
 * DJ the Zeitgeist poster. WAND_TIP is measured on that file; measure again if the art changes.
 */

export const MASCOT_SRC = "/images/mascot/dj-zeitgeist.webp";
const MASCOT_W = 480;
const MASCOT_H = 377;
/** Where the tip of the wand sits in the art, as a share of its width and height. */
const WAND_TIP = { left: "89%", top: "48.7%" };

/** The poster's starfield as a few fixed specks: [left %, top %, size px, delay s]. */
const STARS: Array<[number, number, number, number]> = [
  [5, 16, 2, 0],
  [13, 70, 1.5, -1.2],
  [26, 9, 1.5, -2.1],
  [37, 44, 1, -0.6],
  [48, 6, 2, -2.8],
  [55, 58, 1.5, -1.7],
  [63, 18, 1, -0.3],
  [72, 80, 1.5, -2.4],
  [84, 10, 2, -1.1],
  [94, 46, 1.5, -1.9],
];

/** The still sound rings around his headphones: [radius in the ring box's 0-100 space, opacity]. */
const RINGS: Array<[number, number]> = [
  [26, 0.4],
  [37, 0.24],
  [48, 0.12],
];

/** A record's grooves, as radii in its 0-100 box: between the label's edge (37) and the rim. */
const GROOVE_RADII = [40.5, 44, 47.5];

/** The glows and the starfield behind the whole hero. */
export function MascotBackdrop() {
  return (
    <>
      <span className={`pointer-events-none absolute -right-16 top-6 h-80 w-80 rounded-full bg-[#826bff]/35 blur-3xl ${s.glow}`} aria-hidden="true" />
      <span
        className={`pointer-events-none absolute -left-24 top-24 h-64 w-64 rounded-full bg-[#ffcc5f]/[0.12] blur-3xl ${s.glow}`}
        style={{ animationDelay: "-3.5s" }}
        aria-hidden="true"
      />
      {STARS.map(([left, top, size, delay], i) => (
        <span
          key={i}
          className={`pointer-events-none absolute rounded-full bg-white ${s.twinkle}`}
          style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${delay}s` }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

/** Numbers in the line render gold, so the count and the viewer's number read first. */
function withGoldNumbers(line: string): React.ReactNode[] {
  return line.split(/(#?\d[\d,]*)/).map((part, i) =>
    /^#?\d/.test(part) ? (
      <span key={i} className="text-[#ffcc5f]">
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

/** What he says, in a speech bubble whose tail points at him. */
export function MascotBubble({ line, animate }: { line: string; animate: boolean }) {
  return (
    <motion.div
      initial={animate ? { opacity: 0, scale: 0.85, x: 10 } : false}
      animate={{ opacity: 1, scale: 1, x: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 22, delay: 0.45 }}
      style={{ transformOrigin: "100% 50%" }}
      className="relative rounded-2xl bg-[#1f1836] px-3.5 py-2.5 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10 sm:px-4 sm:py-3"
      data-welcome-mascot-line
    >
      <p className="text-pretty font-author text-[15px] font-semibold leading-snug text-white sm:text-[17px]">{withGoldNumbers(line)}</p>
      <svg className="absolute -right-[9px] top-1/2 h-4 w-[10px] -translate-y-1/2" viewBox="0 0 10 16" aria-hidden="true">
        <path d="M0 0 L10 8 L0 16 Z" fill="#1f1836" />
        <path d="M0 0.5 L9.2 8 L0 15.5" fill="none" stroke="rgba(255,255,255,0.1)" />
      </svg>
    </motion.div>
  );
}

/** The spark on the wand's tip, with a few motes drifting off it. */
function Sparkle() {
  return (
    <span className="absolute block h-4 w-4 -translate-x-1/2 -translate-y-1/2 sm:h-[22px] sm:w-[22px]">
      <span className="absolute -inset-2.5 rounded-full bg-[#b69cff]/55 blur-md" />
      <svg viewBox="0 0 24 24" className={`relative block h-full w-full ${s.sparkle}`}>
        <path d="M12 0 L14.2 9.8 L24 12 L14.2 14.2 L12 24 L9.8 14.2 L0 12 L9.8 9.8 Z" fill="#fff" />
      </svg>
      {[0, 1, 2].map((i) => (
        <span key={i} className={`absolute left-1/2 top-1/2 h-[3px] w-[3px] rounded-full bg-[#e9ddff] ${s.mote}`} style={{ animationDelay: `${-i * 0.7}s` }} />
      ))}
    </span>
  );
}

/** A record's grooves, drawn as fine rings rather than shaded, so the deck holds no gradient. */
function Grooves() {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100">
      {GROOVE_RADII.map((r) => (
        <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#fff" strokeOpacity={0.12} strokeWidth={0.75} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

/**
 * One of the two records on his deck. The guest's label is their face in a gold ring; the show's
 * label is its art on a violet plate, square like every show, sitting inside the grooves. A
 * record for the fan's pick carries a "?" on the same label.
 */
function Disc({ kind, mark }: { kind: "person" | "show"; mark: WelcomeMark }) {
  const person = kind === "person";
  const label =
    mark === null ? (
      <MysteryGlyph kind={kind} className="text-[18px] sm:text-[28px]" />
    ) : (
      <Face src={mark.src} name={mark.name} textClass={person ? "text-[12px] sm:text-[18px]" : "text-[11px] sm:text-[16px]"} />
    );
  return (
    <span
      className={`relative block h-12 w-12 flex-none rounded-full bg-[#07050d] ring-1 ring-white/10 sm:h-20 sm:w-20 ${
        person ? "shadow-[0_0_26px_-6px_rgba(255,204,95,0.7)]" : "shadow-[0_0_26px_-6px_rgba(130,107,255,0.9)]"
      }`}
      data-welcome-disc={kind}
      data-welcome-mystery={mark === null ? "" : undefined}
    >
      <Grooves />
      {person ? (
        <span className="absolute inset-[13%] rounded-full p-[2px]" style={{ background: GOLD_RING }}>
          <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#1c1240]">{label}</span>
        </span>
      ) : (
        <span className="absolute inset-[18%] rounded-[8px] p-[2px] sm:rounded-[12px]" style={{ background: VIOLET_PLATE }}>
          <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[6px] bg-[#1c1240] sm:rounded-[10px]">{label}</span>
        </span>
      )}
    </span>
  );
}

/** DJ the Zeitgeist behind his deck, with the guest's record and the show's record on it. */
export function MascotScene({ person, show, animate }: { person: WelcomeMark; show: WelcomeMark; animate: boolean }) {
  const [artLoaded, setArtLoaded] = useState(false);
  const [artFailed, setArtFailed] = useState(false);
  // A cached image can decode before React attaches onLoad.
  const artRef = useCallback((node: HTMLImageElement | null) => {
    if (!node?.complete) return;
    if (node.naturalWidth > 0) setArtLoaded(true);
    else setArtFailed(true);
  }, []);

  return (
    // The pairing is named in the title right beside this, so the scene is decoration.
    <div className="relative" aria-hidden="true" data-welcome-mascot>
      {/* Sound rings around his headphones, still. */}
      <svg
        className="pointer-events-none absolute left-1/2 top-[30%] w-[125%] -translate-x-1/2 -translate-y-1/2 overflow-visible"
        viewBox="0 0 100 100"
        data-welcome-rings
      >
        {RINGS.map(([r, alpha]) => (
          <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#a594ff" strokeOpacity={alpha} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>

      <motion.div
        initial={animate ? { opacity: 0, y: 28 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.1 }}
      >
        <div className={`relative sm:-mx-[6%] ${s.djBob}`} style={{ aspectRatio: `${MASCOT_W} / ${MASCOT_H}` }}>
          {!artFailed && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={artRef}
              src={MASCOT_SRC}
              width={MASCOT_W}
              height={MASCOT_H}
              alt=""
              draggable={false}
              className={`absolute inset-0 h-full w-full select-none transition-opacity duration-500 ${artLoaded ? "opacity-100" : "opacity-0"}`}
              onLoad={() => setArtLoaded(true)}
              onError={() => setArtFailed(true)}
            />
          )}
          {artLoaded && (
            <span className="pointer-events-none absolute" style={WAND_TIP}>
              <Sparkle />
            </span>
          )}
        </div>
      </motion.div>

      {/* The deck overhangs its column as far as he does on a laptop, so his robe never shows
          past its ends. */}
      <motion.div
        initial={animate ? { opacity: 0, y: 16 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 24, delay: 0.22 }}
        className="relative z-10 -mt-[15%] flex items-center justify-between gap-1.5 rounded-2xl bg-[#1a1430] p-2 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.9)] ring-1 ring-white/10 sm:-mx-[6%] sm:rounded-[18px] sm:p-2.5"
        data-welcome-deck
      >
        <Disc kind="person" mark={person} />
        <ChevronsRight className={`h-5 w-5 flex-none text-[#ffcc5f] sm:h-6 sm:w-6 ${s.chevrons}`} strokeWidth={2.5} />
        <Disc kind="show" mark={show} />
      </motion.div>
    </div>
  );
}
