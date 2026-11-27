"use client";

import React, { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";
import { getFEAccessToken } from "@/utils/auth";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { LANE_LABEL, SPIN_LANES, type SpinLane } from "../research/lanes";

/** Roughly what one click adds. */
const TARGET = 100;
/** People researched per call; about half survive the "has a dLogos page" check. */
const PER_CALL = 10;
/** Lanes researched at once. The server's save merges parallel batches, so none is lost to a race. */
const PARALLEL = 3;
/** Thin lanes are normal (people without a dLogos page are dropped), so allow extra calls, never an endless loop. */
const MAX_CALLS = 24;

type Line = { id: number; lane: SpinLane; state: "running" | "done" | "failed"; added?: number; note?: string };

interface GenerateEnvelope {
  success?: boolean;
  data?: { added?: number; storedTotal?: number } | null;
  message?: string;
  error?: string | null;
}

/**
 * Admins only (a dlogos.xyz account): "Generate 100 more". Each call asks the
 * server for one lane's worth of new pairings, written by the same research
 * prompt as the committed pool and saved to the `spin_generated_pool` row;
 * after each one the machine reloads the pool, so new cards can land on the
 * very next pull. The server checks the admin session; this button only hides
 * itself from everyone else.
 *
 * Top-left, under the wordmark: the bottom of the screen belongs to SPIN. Stays
 * mounted while the machine is away from home, so a run in progress is not cut
 * short by a spin; only the launcher hides.
 */
export function SpinAdminPanel({ visible, onGenerated }: { visible: boolean; onGenerated: () => void }) {
  const { isAdmin } = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const stopRef = useRef(false);

  const run = useCallback(async () => {
    stopRef.current = false;
    setRunning(true);
    setLines([]);
    let token: string;
    try {
      token = await getFEAccessToken();
    } catch {
      setLines([{ id: 0, lane: SPIN_LANES[0], state: "failed", note: "Sign in with your dlogos.xyz account first." }]);
      setRunning(false);
      return;
    }
    let added = 0;
    let calls = 0;
    let denied = false;
    // Start from a different lane each run, so repeated clicks do not always feed the same lanes first.
    const offset = Math.floor(Math.random() * SPIN_LANES.length);
    const more = () => !stopRef.current && !denied && added < TARGET && calls < MAX_CALLS;
    const patch = (id: number, p: Partial<Line>) => setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...p } : l)));

    // A few workers, each taking the next lane in the rotation until the target is met.
    const worker = async () => {
      while (more()) {
        const id = calls++;
        const lane = SPIN_LANES[(offset + id) % SPIN_LANES.length];
        setLines((prev) => [...prev, { id, lane, state: "running" }]);
        try {
          const res = await fetch("/api/v2/spin/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ lane, count: PER_CALL }),
          });
          const body = (await res.json().catch(() => ({}))) as GenerateEnvelope;
          if (res.status === 401 || res.status === 403) {
            denied = true;
            patch(id, { state: "failed", note: "Only dlogos.xyz accounts can generate." });
          } else if (body.error === "RESEARCH_OUT_OF_CREDIT") {
            // Every other lane would fail the same way: stop them all.
            denied = true;
            patch(id, { state: "failed", note: body.message ?? "Generation is paused." });
          } else if (!body.success) {
            patch(id, { state: "failed", note: body.message ?? "That lane failed. The others keep going." });
          } else {
            const n = body.data?.added ?? 0;
            added += n;
            if (typeof body.data?.storedTotal === "number") setTotal((t) => Math.max(t ?? 0, body.data?.storedTotal ?? 0));
            patch(id, { state: "done", added: n });
            if (n > 0) onGenerated();
          }
        } catch {
          patch(id, { state: "failed", note: "The request did not come back. The others keep going." });
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    setRunning(false);
  }, [onGenerated]);

  if (!isAdmin) return null;
  const added = lines.reduce((sum, l) => sum + (l.added ?? 0), 0);
  const showLauncher = visible && !open;
  const showChip = !visible && running;

  return (
    <>
      {(showLauncher || showChip) && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed left-4 top-16 z-[80] flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#0d0a18]/80 px-3.5 text-[12px] font-semibold text-white/70 backdrop-blur-md transition hover:border-white/40 hover:text-white"
          data-spin-admin-open
        >
          <Sparkles className={`h-3.5 w-3.5 text-[#ffcc5f] ${running ? "animate-pulse" : ""}`} aria-hidden />
          {running ? `Generating: ${added} added` : "Admin: add pairings"}
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Generate pairings"
            className="fixed left-4 top-16 z-[80] w-[min(340px,calc(100vw-32px))] overflow-hidden rounded-3xl border border-white/12 bg-[#0d0a18]/95 p-4 shadow-[0_30px_90px_-20px_rgba(130,107,255,0.55)] backdrop-blur-2xl"
            initial={{ y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0, transition: { duration: 0.14 } }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            data-spin-admin
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[16px] font-semibold">Add about {TARGET} pairings</p>
                <p className="mt-1 text-[12px] leading-snug text-white/55">
                  Researches this month&apos;s news, three lanes at a time, about 3 minutes a round. Only people with a dLogos page make it in. Keep this tab open.
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 flex-none items-center justify-center rounded-full border border-white/15 text-white/60 hover:text-white">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>

            {lines.length > 0 && (
              <ul className="mt-3 max-h-[40vh] space-y-1 overflow-y-auto pr-1 text-[13px]" data-spin-admin-lines>
                {lines.map((l) => (
                  <li key={l.id} className="flex items-baseline justify-between gap-3">
                    <span className="text-white/80">{LANE_LABEL[l.lane]}</span>
                    <span className={l.state === "failed" ? "text-right text-[#ff8a8a]" : "text-white/55"}>
                      {l.state === "running" ? "Researching..." : l.state === "done" ? `+${l.added}` : l.note}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-[12px] text-white/50" data-spin-admin-summary>
                {lines.length === 0 ? "" : `${added} added${total !== null ? `, ${total} generated so far` : ""}.`}
              </p>
              {running ? (
                <button
                  type="button"
                  onClick={() => (stopRef.current = true)}
                  className="h-10 flex-none rounded-full border border-white/20 px-4 text-[13px] font-semibold text-white/80 hover:text-white"
                  data-spin-admin-stop
                >
                  Stop after these
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void run()}
                  className="h-10 flex-none rounded-full bg-gradient-to-b from-[#ffe08a] to-[#ffcc5f] px-5 text-[14px] font-bold text-[#1a1206] shadow-[0_5px_0_0_#7a5516] transition active:translate-y-[3px] active:shadow-[0_2px_0_0_#7a5516]"
                  data-spin-admin-generate
                >
                  {lines.length ? "Generate more" : "Generate"}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
