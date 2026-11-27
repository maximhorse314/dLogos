"use client";

import React from "react";
import { ExternalLink, Star } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { Beneficiary, PayoutSplit } from "./types";

interface BeneficiaryModalProps {
  beneficiary: Beneficiary;
  payout: PayoutSplit;
  open: boolean;
  onClose: () => void;
}

export function BeneficiaryModal({ beneficiary, payout, open, onClose }: BeneficiaryModalProps) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md border-neutral-800 bg-neutral-950 p-0 text-white">
        <div className="border-b border-neutral-900 px-6 pt-6 pb-5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-400">
            Raising for
          </div>
          <div className="mt-2 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/15 text-2xl text-amber-300">
              <Star className="h-6 w-6 fill-current" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white">{beneficiary.name}</h2>
              <p className="text-xs text-neutral-500">{beneficiary.blurb}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4 px-6 py-5 text-sm leading-relaxed text-neutral-300">
          {beneficiary.mission && (
            <section>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Mission
              </div>
              <p className="mt-1">{beneficiary.mission}</p>
            </section>
          )}

          {beneficiary.fundUse && (
            <section>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
                Where the pot&apos;s {payout.beneficiaryPct}% goes
              </div>
              <p className="mt-1">{beneficiary.fundUse}</p>
            </section>
          )}

          <div className="rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2.5 text-xs">
            <span className="font-semibold text-amber-300">
              {payout.beneficiaryPct}% of every stake
            </span>{" "}
            on this debate goes to {beneficiary.name}, regardless of who wins.
          </div>
        </div>

        {beneficiary.websiteUrl && (
          <div className="border-t border-neutral-900 px-6 py-4">
            <a
              href={beneficiary.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-300 hover:text-amber-200"
            >
              Visit {beneficiary.name}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
