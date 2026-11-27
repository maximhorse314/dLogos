"use client";

import { useMemo, useEffect, useState } from "react";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import { usePodcasts } from "@/hooks/usePodcasts";
import { imageUrlOr } from "@/lib/images/renderable";
import { initialsFromName } from "@/utils/utils";

import Image from "next/image";
interface ImageEntry { src: string; alt: string; href: string }
interface LayoutSlot { x: number; y: number; size: number; type: "speaker" | "podcast" }

const LAYOUT: LayoutSlot[] = [
  { x: 35, y: 22, size: 66, type: "podcast" },
  { x: 72, y: 14, size: 58, type: "podcast" },
  { x: 55, y: 55, size: 62, type: "podcast" },
  { x: 88, y: 46, size: 54, type: "podcast" },
  { x: 22, y: 78, size: 54, type: "podcast" },
  { x: 16, y: 10, size: 50, type: "speaker" },
  { x: 50, y: 6, size: 46, type: "speaker" },
  { x: 90, y: 6, size: 42, type: "speaker" },
  { x: 13, y: 42, size: 48, type: "speaker" },
  { x: 42, y: 38, size: 44, type: "speaker" },
  { x: 78, y: 33, size: 46, type: "speaker" },
  { x: 94, y: 25, size: 40, type: "speaker" },
  { x: 68, y: 72, size: 48, type: "speaker" },
  { x: 40, y: 85, size: 42, type: "speaker" },
  { x: 85, y: 68, size: 44, type: "speaker" },
  { x: 8, y: 62, size: 40, type: "speaker" },
  { x: 55, y: 92, size: 38, type: "speaker" },
  { x: 96, y: 58, size: 38, type: "speaker" },
];

// Topics that float on some edges — subtle context labels
const EDGE_TOPICS = [
  "AI safety", "gene editing", "nuclear energy", "longevity",
  "open source AI", "housing crisis", "creator economy", "prediction markets",
  "space governance", "psychedelics", "education reform", "digital identity",
  "climate tech", "epistemic crisis", "network states",
];

const CONNECTIONS: [number, number][] = [
  [5, 0], [6, 0], [6, 1], [7, 1], [8, 0], [9, 0], [9, 2],
  [10, 1], [10, 3], [11, 1], [11, 3], [12, 2], [12, 3],
  [13, 2], [13, 4], [14, 3], [15, 4], [15, 0], [16, 2], [16, 4], [17, 3],
];

function NodeImage({ slot, entry }: { slot: LayoutSlot; entry: ImageEntry }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const broken = !!entry.src && failedSrc === entry.src;

  if (slot.type === "speaker") {
    return (
      <div
        className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-lg shadow-black/10 dark:shadow-dld-gold2/10"
        style={{ width: slot.size, height: slot.size }}
      >
        <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
          {broken ? (
            <div
              className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center"
            >
              <span className="font-bold text-dld-goldInk" style={{ fontSize: Math.round(slot.size * 0.3) }}>
                {initialsFromName(entry.alt.replace(/^@/, ""))}
              </span>
            </div>
          ) : (
            <Image
              src={entry.src}
              alt={entry.alt}
              width={slot.size}
              height={slot.size}
              sizes={`${slot.size}px`}
              loading="lazy"
              className="w-full h-full rounded-full object-cover"
              onError={() => setFailedSrc(entry.src ?? null)}
            />
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      className="rounded-xl p-[2px] shadow-lg shadow-black/10 dark:shadow-dld-violet/10"
      style={{ width: slot.size, height: slot.size, background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
    >
      <div className="w-full h-full rounded-[10px] bg-white dark:bg-[#0e0b16] p-[3px]">
        <Image
          src={entry.src}
          alt={entry.alt}
          width={slot.size}
          height={slot.size}
          sizes={`${slot.size}px`}
          loading="lazy"
          className="w-full h-full rounded-lg object-cover"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = "/images/podcast_banner.png";
          }}
        />
      </div>
    </div>
  );
}

function CyclingNode({
  slot, index, imagePool, nodeCount,
}: {
  slot: LayoutSlot; index: number; imagePool: ImageEntry[]; nodeCount: number;
}) {
  const offset = index % Math.max(imagePool.length, 1);
  const [idxA, setIdxA] = useState(offset);
  const [idxB, setIdxB] = useState((offset + 1) % imagePool.length);
  const [showA, setShowA] = useState(true);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setEntered(true), index * 150);
    return () => clearTimeout(t);
  }, [index]);

  useEffect(() => {
    if (imagePool.length <= nodeCount) return;
    const cycleMs = 5500 + (index * 900);
    const startDelay = 4500 + (index * 750);
    let intervalId: ReturnType<typeof setInterval>;
    const timeoutId = setTimeout(() => {
      intervalId = setInterval(() => {
        setShowA((prev) => {
          if (prev) setIdxB((b) => (b + nodeCount) % imagePool.length);
          else setIdxA((a) => (a + nodeCount) % imagePool.length);
          return !prev;
        });
      }, cycleMs);
    }, startDelay);
    return () => { clearTimeout(timeoutId); if (intervalId) clearInterval(intervalId); };
  }, [imagePool.length, index, nodeCount]);

  const entryA = imagePool[idxA];
  const entryB = imagePool[idxB];
  if (!entryA || !entryB) return null;

  const currentEntry = showA ? entryA : entryB;

  return (
    <a
      href={currentEntry.href}
      className="absolute pointer-events-auto cursor-pointer group/node"
      style={{
        left: `${slot.x}%`, top: `${slot.y}%`,
        opacity: entered ? 1 : 0,
        transform: entered ? "translate(-50%, -50%) scale(1)" : "translate(-50%, -50%) scale(0.85)",
        transition: "opacity 1s ease, transform 1s ease",
        animation: entered ? `node-float ${3.5 + (index % 4) * 0.7}s ease-in-out infinite alternate` : undefined,
        zIndex: slot.type === "podcast" ? 2 : 1,
      }}
    >
      <div className="transition-transform duration-200 group-hover/node:scale-110">
        <div className="absolute inset-0" style={{ opacity: showA ? 1 : 0, transition: "opacity 1.2s ease" }}>
          <NodeImage slot={slot} entry={entryA} />
        </div>
        <div style={{ opacity: showA ? 0 : 1, transition: "opacity 1.2s ease" }}>
          <NodeImage slot={slot} entry={entryB} />
        </div>
      </div>
    </a>
  );
}

/* ── Cycling SVG Lines ── */
function ConnectionLines({ activeIndices }: { activeIndices: Set<number> }) {
  const LINES_PER_GROUP = 7;
  const [group, setGroup] = useState(0);
  const [fading, setFading] = useState(false);

  // All valid connections as percentage coords
  const allConns = useMemo(() => {
    return CONNECTIONS
      .filter(([from, to]) => activeIndices.has(from) && activeIndices.has(to))
      .map(([from, to]) => ({
        x1: LAYOUT[from].x, y1: LAYOUT[from].y,
        x2: LAYOUT[to].x, y2: LAYOUT[to].y,
      }));
  }, [activeIndices]);

  // Cycle groups every 6s
  useEffect(() => {
    if (allConns.length <= LINES_PER_GROUP) return;
    const groups = Math.ceil(allConns.length / LINES_PER_GROUP);
    const id = setInterval(() => {
      setFading(true);
      setTimeout(() => { setGroup((g) => (g + 1) % groups); setFading(false); }, 800);
    }, 6000);
    return () => clearInterval(id);
  }, [allConns.length]);

  const visible = useMemo(() => {
    if (allConns.length === 0) return [];
    if (allConns.length <= LINES_PER_GROUP) return allConns;
    const start = (group * LINES_PER_GROUP) % allConns.length;
    return Array.from({ length: LINES_PER_GROUP }, (_, i) => allConns[(start + i) % allConns.length]);
  }, [allConns, group]);

  if (visible.length === 0) return null;

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full"
      style={{ opacity: fading ? 0 : 1, transition: "opacity 0.8s ease", zIndex: 0 }}
    >
      <defs>
        <linearGradient id="lg-v" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#826BFF" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id="lg-g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFCC5F" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.25" />
        </linearGradient>
        <filter id="gl">
          <feGaussianBlur stdDeviation="0.4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {visible.map((c, i) => {
        const mx = (c.x1 + c.x2) / 2;
        const my = (c.y1 + c.y2) / 2;
        const topicIdx = (group * LINES_PER_GROUP + i) % EDGE_TOPICS.length;
        const showTopic = i % 2 === 0; // only every other line
        return (
          <g key={`${group}-${i}`}>
            <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2}
              stroke={i % 2 === 0 ? "#826BFF" : "#FFCC5F"}
              strokeWidth="0.5" strokeOpacity="0.15" filter="url(#gl)" />
            <line x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2}
              stroke={`url(#${i % 2 === 0 ? "lg-v" : "lg-g"})`}
              strokeWidth="0.2" strokeDasharray="1 1" strokeLinecap="round">
              <animate attributeName="stroke-dashoffset" from="0" to="-4" dur="3s" repeatCount="indefinite" />
            </line>
            {showTopic && (
              <text
                x={mx} y={my - 1.2}
                textAnchor="middle"
                fontSize="1.8"
                fontFamily="ui-monospace, monospace"
                fill="currentColor"
                className="text-gray-500/50 dark:text-white/[0.25]"
                style={{ letterSpacing: "0.03em" }}
              >
                {EDGE_TOPICS[topicIdx]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function HeroVisualGrid() {
  const { nominations } = useHottestNominees({
    sortBy: "top", limit: 50, includeNominee: true, includePodcast: true,
  });
  const { podcasts } = usePodcasts({
    sortBy: "votes_count_period", days: 30, limit: 20,
  });

  const { speakerPool, podcastPool } = useMemo(() => {
    const speakers: ImageEntry[] = [], pods: ImageEntry[] = [];
    const seenS = new Set<string>(), seenP = new Set<string>();
    for (const nom of nominations) {
      const sImg = nom.nominee?.image_url;
      // handle-URL surface — X-less guests need slug URLs (docs/tech-debt.md)
      if (sImg && !sImg.includes("placeholder") && nom.x_handle && !seenS.has(nom.x_handle)) {
        seenS.add(nom.x_handle);
        const handle = nom.x_handle.replace(/^@/, "");
        speakers.push({
          src: imageUrlOr(sImg) || sImg,
          alt: nom.x_handle,
          href: `/profiles/${handle}`,
        });
      }
      const pImg = nom.podcast?.image_url;
      const pSlug = nom.podcast?.slug || "";
      if (pImg && !pImg.includes("placeholder") && !seenP.has(pSlug)) {
        seenP.add(pSlug);
        pods.push({
          src: imageUrlOr(pImg) || pImg,
          alt: nom.podcast?.name || "",
          href: `/podcasts/${pSlug}`,
        });
      }
    }
    for (const pod of podcasts) {
      const pImg = pod.image_url;
      if (pImg && !pImg.includes("placeholder") && !seenP.has(pod.slug || "")) {
        seenP.add(pod.slug || "");
        pods.push({
          src: imageUrlOr(pImg) || pImg,
          alt: pod.name,
          href: `/podcasts/${pod.slug}`,
        });
      }
    }
    return { speakerPool: speakers, podcastPool: pods };
  }, [nominations, podcasts]);

  const activeSlots = useMemo(() => {
    const podSlots = LAYOUT.filter((s) => s.type === "podcast");
    const spkSlots = LAYOUT.filter((s) => s.type === "speaker");
    return [
      ...podSlots.slice(0, Math.min(podSlots.length, podcastPool.length)),
      ...spkSlots.slice(0, Math.min(spkSlots.length, speakerPool.length)),
    ];
  }, [speakerPool.length, podcastPool.length]);

  const activeLayoutIndices = useMemo(() => {
    const set = new Set<number>();
    let pi = 0, si = 0;
    for (let i = 0; i < LAYOUT.length; i++) {
      if (LAYOUT[i].type === "podcast" && pi < podcastPool.length) { set.add(i); pi++; }
      else if (LAYOUT[i].type === "speaker" && si < speakerPool.length) { set.add(i); si++; }
    }
    return set;
  }, [speakerPool.length, podcastPool.length]);

  const speakerNodeCount = activeSlots.filter((s) => s.type === "speaker").length;
  const podcastNodeCount = activeSlots.filter((s) => s.type === "podcast").length;

  if (speakerPool.length < 4 || podcastPool.length < 2) return null;

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes node-float {
          0% { transform: translate(-50%, -50%) translateY(0px); }
          100% { transform: translate(-50%, -50%) translateY(-6px); }
        }
      `}} />

      <div className="absolute right-0 top-8 bottom-0 w-[55%] lg:w-[52%] pointer-events-none hidden md:block overflow-hidden">
        {/* Connection lines — percentage-based SVG, no pixel measurement needed */}
        <ConnectionLines activeIndices={activeLayoutIndices} />

        {/* Nodes */}
        {activeSlots.map((slot, i) => (
          <CyclingNode
            key={`${slot.type}-${slot.x}-${slot.y}`}
            slot={slot} index={i}
            imagePool={slot.type === "speaker" ? speakerPool : podcastPool}
            nodeCount={slot.type === "speaker" ? speakerNodeCount : podcastNodeCount}
          />
        ))}
      </div>
    </>
  );
}
