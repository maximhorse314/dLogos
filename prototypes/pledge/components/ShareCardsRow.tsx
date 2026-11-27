"use client";

import React, { useCallback } from "react";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import { formatUsd } from "./potLogic";
import type { Beneficiary, PledgeReceipt, PledgerRole, PotPairing } from "./types";

interface ShareCardsRowProps {
  pairing: PotPairing;
  beneficiary: Beneficiary;
  receipt: PledgeReceipt;
  role?: PledgerRole;
}

type CardKind = "personal" | "pot" | "combined";

const CARD_LABEL: Record<CardKind, string> = {
  personal: "Your stake",
  pot: "Pledged",
  combined: "Stake + pot",
};

/**
 * The three champion cards, DOM-rendered stand-ins for the canvas share-card
 * pipeline (lib/canvas-share) — always dark, like the boosted card the team
 * ships today. Personal = identity flex, Pot = the FOMO number, Combined =
 * both on one card. X intent + copy only; the real build routes through the
 * useShare chokepoint.
 */
export function ShareCardsRow({ pairing, beneficiary, receipt, role = "fan" }: ShareCardsRowProps) {
  const shortBeneficiary = beneficiary.name.split(" ").slice(0, 2).join(" ");

  const shareTextFor = useCallback(
    (kind: CardKind): string => {
      const pot = formatUsd(receipt.newTotalCents);
      const mine = formatUsd(receipt.amountCents);
      const pair = `${pairing.guestName} on ${pairing.showName}`;
      if (kind === "pot") {
        return `Pledges for ${pair} just hit ${pot}. Released to ${shortBeneficiary} only if it happens. Add yours:`;
      }
      if (kind === "personal") {
        if (role === "host") return `The show is in for ${mine} — book ${pairing.guestName}, ${mine} goes to charity. Pile on:`;
        if (role === "guest") return `I'm in for ${mine} on my own appearance — ${pair}. Book it. Join me:`;
        return `I'm in for ${mine} to see ${pair}. Charged only if it happens — otherwise nothing. Join me:`;
      }
      return `I just pledged ${mine}. ${pair} now has ${pot} behind it, released to ${shortBeneficiary} if it happens. Pile on:`;
    },
    [pairing, receipt, shortBeneficiary, role]
  );

  const shareToX = useCallback(
    (kind: CardKind) => {
      const url = `https://dlogos.xyz${pairing.nominationHref}`;
      window.open(
        `https://x.com/intent/post?${new URLSearchParams({ text: shareTextFor(kind), url }).toString()}`,
        "_blank",
        "noopener,noreferrer"
      );
    },
    [pairing.nominationHref, shareTextFor]
  );

  const copyText = useCallback(
    async (kind: CardKind) => {
      try {
        await navigator.clipboard.writeText(`${shareTextFor(kind)} https://dlogos.xyz${pairing.nominationHref}`);
        toast.success("Copied — go recruit.");
      } catch {
        toast.error("Couldn't copy. Long-press the card instead.");
      }
    },
    [pairing.nominationHref, shareTextFor]
  );

  const faces = (
    <div className="flex items-center gap-2">
      <GoldRingAvatar name={pairing.guestName} imageUrl={imageUrlOr(pairing.guestImageUrl)} size="sm" />
      <span className="font-author text-lg font-bold text-dld-gold2">×</span>
      <PodcastGradientBorder>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrlOr(pairing.showImageUrl)}
          alt={pairing.showName}
          className="h-[22px] w-[22px] rounded-[6px] object-cover"
        />
      </PodcastGradientBorder>
    </div>
  );

  const cards: { kind: CardKind; body: React.ReactNode }[] = [
    {
      kind: "personal",
      body: (
        <>
          {faces}
          <div className="font-author mt-3 text-2xl font-black leading-tight text-white">
            {role === "host" ? "The show is in for " : role === "guest" ? "I\u2019ll be there \u2014 " : "I\u2019m in for "}
            <span className="text-dld-gold2">{formatUsd(receipt.amountCents)}</span>
          </div>
          <p className="font-dm-sans mt-1 text-[12px] leading-snug text-white/60">
            to see {pairing.guestName} on {pairing.showName}
          </p>
          <div className="font-dm-sans mt-3 flex items-center justify-between text-[11px] text-white/50">
            <span>
              Total: <span className="font-bold text-white">{formatUsd(receipt.newTotalCents)}</span> →{" "}
              {shortBeneficiary}
            </span>
            <span className="rounded-full bg-dld-gold3/20 px-2 py-0.5 font-bold text-dld-gold2">
              #{receipt.rank}
            </span>
          </div>
        </>
      ),
    },
    {
      kind: "pot",
      body: (
        <>
          <div className="font-dm-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-dld-gold2">
            Pledged
          </div>
          <div className="font-author mt-1 bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-4xl font-black tabular-nums text-transparent">
            {formatUsd(receipt.newTotalCents)}
          </div>
          <p className="font-dm-sans mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-white/50">
            and climbing
          </p>
          <div className="mt-3 flex items-center justify-between">
            {faces}
            <p className="font-dm-sans max-w-[120px] text-right text-[11px] leading-snug text-white/60">
              released to {shortBeneficiary} only if it happens
            </p>
          </div>
        </>
      ),
    },
    {
      kind: "combined",
      body: (
        <>
          <div className="flex items-center justify-between">
            {faces}
            <span className="font-dm-sans rounded-full bg-dld-gold3/20 px-2 py-0.5 text-[11px] font-bold text-dld-gold2">
              #{receipt.rank} champion
            </span>
          </div>
          <div className="font-author mt-3 text-xl font-black leading-tight text-white">
            My {formatUsd(receipt.amountCents)} took the total to{" "}
            <span className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">
              {formatUsd(receipt.newTotalCents)}
            </span>
          </div>
          <p className="font-dm-sans mt-2 text-[11px] leading-snug text-white/60">
            {pairing.guestName} on {pairing.showName} · charged only if it happens
          </p>
        </>
      ),
    },
  ];

  return (
    <div className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2">
      {cards.map(({ kind, body }) => (
        <div key={kind} className="w-60 flex-shrink-0 snap-start">
          <div className="flex h-44 flex-col justify-between rounded-2xl border border-white/10 bg-[#0b0a12] p-4 shadow-xl">
            <div>{body}</div>
            <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/30">dlogos.xyz</div>
          </div>
          <div className="font-dm-sans mt-2 flex items-center justify-between px-0.5">
            <span className="text-[11px] uppercase tracking-wide text-gray-500">{CARD_LABEL[kind]}</span>
            <span className="flex gap-1">
              <button
                type="button"
                onClick={() => shareToX(kind)}
                className="rounded-md px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
              >
                Post on 𝕏
              </button>
              <button
                type="button"
                onClick={() => void copyText(kind)}
                aria-label={`Copy ${CARD_LABEL[kind]} message`}
                className="rounded-md px-2 py-1 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
