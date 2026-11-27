"use client";

import React, { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useReducedMotion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { getInitials } from "@/utils/utils";
import type { SpinCause } from "@/lib/spin/causes";
import { pledgeCrowdFor, type CrowdPledge } from "@/lib/spin/crowd";
import { PairHeader, RotatingLine, SideRail, StepFrame, useWide } from "@/app/_shared/sections/play/spin/FlowParts";
import { PLEDGE_AMOUNTS, PLEDGE_HEADLINES, formatUsd, parsePledge } from "@/lib/spin/flowCopy";
import s from "@/app/_shared/sections/play/spin/spin.module.css";
import { useAutoScroll } from "./useAutoScroll";
import type { SpinLanding } from "@/lib/spin/types";
import { imageUrlOr } from "@/lib/images/renderable";

interface PledgePanelProps {
  landing: SpinLanding;
  loaded: Set<string>;
  /** Best fit first: the first one opens pre-selected, the rest are the alternatives. */
  causes: SpinCause[];
  amount: number | null;
  onAmount: (next: number | null) => void;
  causeSlug: string;
  onCause: (slug: string) => void;
  /** A phone keyboard is up (typing an amount): the room steps aside. */
  compact?: boolean;
}

/**
 * Put money behind it. The fans who got here first, then an amount and a
 * cause that fits the pairing (already picked, changeable). One tap on the big
 * button below and it is done: nothing is charged unless the episode happens,
 * and in this prototype nothing is charged at all.
 *
 * Like the say-why screen it has no button of its own: the arena's zone
 * carries "Put $25 on it", with Skip for now and Spin again under it.
 */
export function PledgePanel({ landing, loaded, causes, amount, onAmount, causeSlug, onCause, compact = false }: PledgePanelProps) {
  const wide = useWide();
  const [custom, setCustom] = useState(false);
  const [typed, setTyped] = useState("");
  const [choosing, setChoosing] = useState(false);
  const cause = causes.find((c) => c.slug === causeSlug) ?? causes[0];
  const room = useMemo(() => pledgeCrowdFor(landing, causes.map((c) => c.name)), [landing, causes]);
  const half = Math.ceil(room.pledges.length / 2);

  return (
    <StepFrame
      wide={wide}
      name="pledge"
      left={<PledgeRail side="left" pledges={room.pledges.slice(0, half)} />}
      right={<PledgeRail side="right" pledges={room.pledges.slice(half)} />}
    >
      {/* The room (who, the headline, the fans who pledged) flexes and, on a short phone, scrolls. The controls under
          it never do: the amounts, the cause and the promise stay put, right above the button. */}
      <div className={`${s.clips} flex w-full flex-col overscroll-contain ${wide ? "flex-none" : "min-h-0 flex-1 overflow-y-auto"}`} data-spin-pledge-scroll>
      <div className="flex min-h-full w-full flex-none flex-col items-center">
      <PairHeader landing={landing} loaded={loaded} receipt="Counted" />

      <h2 className="mt-2.5 w-full flex-none text-center text-[min(clamp(28px,7.6vw,50px),7.4dvh)] font-semibold leading-[1.02] tracking-[-0.025em]">
        <RotatingLine lines={PLEDGE_HEADLINES} className="justify-items-center" />
      </h2>

      {/* Who got here first. */}
      {!compact && (
        <p className="mt-3 flex-none text-center text-[14px] text-white/65" data-spin-pledge-total>
          <span className="text-[18px] font-semibold tabular-nums text-[#ffcc5f]">{formatUsd(room.total)}</span> pledged by{" "}
          <span className="font-semibold text-white/85">{room.backers} fans</span>
        </p>
      )}
      {!compact && !wide && <PledgeWall pledges={room.pledges} />}
      </div>
      </div>

      {/* How much. */}
      <div className="mt-3 grid w-full flex-none grid-cols-5 gap-2" data-spin-amounts>
        {PLEDGE_AMOUNTS.map((a) => {
          const on = !custom && amount === a;
          return (
            <button
              key={a}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setCustom(false);
                onAmount(a);
              }}
              className={`h-[52px] rounded-2xl text-[19px] font-bold tabular-nums transition duration-150 active:scale-95 ${
                on
                  ? "bg-gradient-to-b from-[#ffe08a] to-[#ffcc5f] text-[#1a1206] shadow-[0_0_30px_-8px_rgba(255,204,95,0.9)]"
                  : "border border-white/15 bg-white/[0.05] text-white/85 hover:border-white/40"
              }`}
              data-spin-amount={a}
            >
              {formatUsd(a)}
            </button>
          );
        })}
        {custom ? (
          <label className="flex h-[52px] items-center rounded-2xl border border-[#ffcc5f]/70 bg-white/[0.08] px-2 text-[19px] font-bold text-[#ffcc5f]">
            $
            <input
              autoFocus
              inputMode="numeric"
              value={typed}
              onChange={(e) => {
                const next = e.target.value.replace(/[^\d]/g, "").slice(0, 5);
                setTyped(next);
                onAmount(parsePledge(next));
              }}
              aria-label="Your own amount in dollars"
              className="w-full min-w-0 bg-transparent text-[19px] font-bold tabular-nums text-white outline-none"
              style={{ userSelect: "text" }}
              data-spin-amount-input
            />
          </label>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCustom(true);
              onAmount(parsePledge(typed));
            }}
            className="h-[52px] rounded-2xl border border-white/15 bg-white/[0.05] text-[15px] font-semibold text-white/70 transition hover:border-white/40"
            data-spin-amount="other"
          >
            Other
          </button>
        )}
      </div>

      {/* Where it goes: the fit is already picked, and one tap opens the rest. */}
      <div className="mt-3 w-full flex-none rounded-3xl border border-white/12 bg-white/[0.05] p-3" data-spin-cause={cause.slug}>
        <div className="flex items-center gap-3">
          <CauseLogo cause={cause} size={44} />
          <div className="min-w-0 flex-1 text-left">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#ffcc5f]">{cause.slug === causes[0].slug ? "Picked for this one" : "Your pick"}</p>
            <p className="truncate text-[16px] font-semibold leading-tight text-white">{cause.name}</p>
            <p className="truncate text-[13px] text-white/55">{cause.line}</p>
          </div>
          <button
            type="button"
            onClick={() => setChoosing((v) => !v)}
            aria-expanded={choosing}
            className="flex h-9 flex-none items-center gap-1 rounded-full border border-white/20 px-3 text-[13px] font-semibold text-white/80 transition hover:border-white/50 hover:text-white"
            data-spin-cause-change
          >
            Change
            <ChevronDown className={`h-3.5 w-3.5 transition ${choosing ? "rotate-180" : ""}`} aria-hidden />
          </button>
        </div>
      </div>

      {/* The promise, bottom aligned right above the button, where the eye is when it decides. While the causes are
          open they take its place for a moment, so nothing on the screen moves. */}
      <div className="relative mt-1.5 flex h-[56px] w-full flex-none items-end justify-center">
        {choosing ? (
          <div className={`${s.clips} flex h-[56px] w-full items-center gap-2 overflow-x-auto rounded-2xl border border-white/15 bg-[#17122a] px-2`} data-spin-cause-options>
            {causes.map((c) => {
              const on = c.slug === cause.slug;
              return (
                <button
                  key={c.slug}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    onCause(c.slug);
                    setChoosing(false);
                  }}
                  className={`flex h-11 flex-none items-center gap-2 rounded-xl border px-2.5 text-left text-[13px] font-semibold transition ${
                    on ? "border-[#ffcc5f] bg-[#ffcc5f]/15 text-white" : "border-white/12 bg-white/[0.04] text-white/80 hover:border-white/40"
                  }`}
                  data-spin-cause-option={c.slug}
                >
                  <CauseLogo cause={c} size={28} />
                  <span className="max-w-[150px] truncate">{c.name}</span>
                  {on && <Check className="h-3.5 w-3.5 flex-none text-[#ffcc5f]" aria-hidden />}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="w-full whitespace-nowrap pb-1.5 text-center text-[clamp(14px,4.1vw,19px)] font-semibold leading-tight text-white" data-spin-promise>
            You are only charged if the episode happens.
          </p>
        )}
      </div>
    </StepFrame>
  );
}

function PledgeRow({ pledge, big = false }: { pledge: CrowdPledge; big?: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 rounded-2xl bg-white/[0.06] ${big ? "px-3.5 py-3" : "px-3 py-2"}`} data-spin-pledge-row>
      <HexagonVoterAvatar src={pledge.fan.imageUrl} alt="" initials={getInitials(pledge.fan.name)} size={big ? "sm" : "xs"} variant="gold" className="flex-none" />
      <p className={`min-w-0 flex-1 text-left leading-snug text-white/80 ${big ? "text-[15px]" : "text-[13.5px]"}`}>
        <span className="font-semibold text-white">{pledge.fan.name}</span> put{" "}
        <span className="font-bold tabular-nums text-[#ffcc5f]">{formatUsd(pledge.amount)}</span> on it
        <span className="block truncate text-[12px] text-white/45">for {pledge.cause}</span>
      </p>
    </div>
  );
}

/** The phone's wall of pledges: it climbs on its own and a thumb can drag it. */
function PledgeWall({ pledges }: { pledges: CrowdPledge[] }) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const still = Boolean(useReducedMotion());
  useAutoScroll(scroller, { axis: "y", direction: -1, speed: 20, still, contentKey: pledges.length });
  const copy = (hidden: boolean) => (
    <div className="flex flex-col gap-2 pb-2" aria-hidden={hidden || undefined}>
      {pledges.map((p, i) => (
        <PledgeRow key={`${p.fan.id}-${i}`} pledge={p} />
      ))}
    </div>
  );
  return (
    <div ref={scroller} className={`${s.wall} ${s.wallHand} ${s.clips} mt-2.5 min-h-[112px] w-full flex-1`} data-spin-pledge-wall aria-label="Fans who pledged">
      {copy(false)}
      {!still && copy(true)}
    </div>
  );
}

function PledgeRail({ side, pledges }: { side: "left" | "right"; pledges: CrowdPledge[] }) {
  return (
    <SideRail side={side} seconds={pledges.length * 5.5} label="Fans who pledged">
      {pledges.map((p, i) => (
        <PledgeRow key={`${p.fan.id}-${i}`} pledge={p} big />
      ))}
    </SideRail>
  );
}

/** A nonprofit's own mark on a white tile (most logos assume a light page), or its initials if the image is out. */
function CauseLogo({ cause, size }: { cause: SpinCause; size: number }) {
  const [failed, setFailed] = useState(false);
  const src = imageUrlOr(cause.logoUrl, "");
  return (
    <span className="flex flex-none items-center justify-center overflow-hidden rounded-xl bg-white" style={{ width: size, height: size }}>
      {src && !failed ? (
        <Image src={src} alt="" width={size} height={size} draggable={false} onError={() => setFailed(true)} className="h-full w-full object-contain" />
      ) : (
        <span className="text-[12px] font-bold text-[#1a1206]">{getInitials(cause.name)}</span>
      )}
    </span>
  );
}
