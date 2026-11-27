"use client";

import React from "react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { DebateData } from "./types";
import { debateToastClassName } from "./toastTheme";

interface SimulatedActivity {
  emoji: string;
  message: string;
  detail?: string;
  /** Optional avatar URL — when present, replaces the emoji in the toast leading slot. */
  avatar?: string;
  alt?: string;
}

function buildPool(data: DebateData): SimulatedActivity[] {
  const a = data.speakerA.name.split(" ")[0];
  const b = data.speakerB.name.split(" ")[0];
  const hosts = data.podcastsInConsideration.map((p) => p.host.split(" ")[0]);
  const stakeAmounts = [10, 25, 50, 100, 250];

  // Pair fake names with stable randomuser.me avatars so each face is
  // consistent and the browser caches the image bytes.
  const fans = [
    { name: "Mira O.", avatar: "https://randomuser.me/api/portraits/women/12.jpg" },
    { name: "Theo R.", avatar: "https://randomuser.me/api/portraits/men/41.jpg" },
    { name: "Ada K.", avatar: "https://randomuser.me/api/portraits/women/63.jpg" },
    { name: "Sam P.", avatar: "https://randomuser.me/api/portraits/men/27.jpg" },
    { name: "Iris V.", avatar: "https://randomuser.me/api/portraits/women/85.jpg" },
    { name: "Noor A.", avatar: "https://randomuser.me/api/portraits/women/34.jpg" },
    { name: "Leo G.", avatar: "https://randomuser.me/api/portraits/men/72.jpg" },
    { name: "Kira W.", avatar: "https://randomuser.me/api/portraits/women/47.jpg" },
  ];

  const pool: SimulatedActivity[] = [];
  for (const fan of fans) {
    const amt = stakeAmounts[Math.floor(Math.random() * stakeAmounts.length)];
    const side = Math.random() < 0.5 ? a : b;
    pool.push({
      emoji: "💰",
      message: `${fan.name} backed ${side}`,
      detail: `$${amt} stake just landed in the pot.`,
      avatar: fan.avatar,
      alt: fan.name,
    });
  }
  for (const host of hosts) {
    pool.push({
      emoji: "📣",
      message: `Someone called on ${host}`,
      detail: `Add your voice — first host to accept becomes the judge.`,
    });
  }
  pool.push({
    emoji: "🔥",
    message: `${a}'s side just crossed $25k`,
    detail: `Pot is heating up.`,
  });
  pool.push({
    emoji: "🎙",
    message: `Lex Fridman is now considering this debate`,
    detail: `Watch this space — host responses are landing.`,
  });
  return pool;
}

function makeAvatarIcon(avatar: string, alt: string): React.ReactNode {
  return React.createElement("img", {
    src: avatar,
    alt,
    width: 28,
    height: 28,
    className: "rounded-full object-cover",
    loading: "lazy",
  });
}

/**
 * Periodically fires bottom-right sonner toasts that simulate real-time
 * activity on the debate. Items are picked round-robin from a randomized
 * pool seeded from `data`. Avatars come from randomuser.me's CDN — the
 * browser caches them so we don't refetch on every toast. Stops on unmount.
 */
export function useActivityToaster(
  data: DebateData,
  opts?: { intervalMs?: number; initialDelayMs?: number }
) {
  const intervalMs = opts?.intervalMs ?? 9000;
  const initialDelayMs = opts?.initialDelayMs ?? 4000;
  const idxRef = useRef(0);
  const startTimerRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    const pool = buildPool(data);
    if (pool.length === 0) return;

    const fire = () => {
      const item = pool[idxRef.current % pool.length];
      idxRef.current += 1;
      const title = item.avatar ? item.message : `${item.emoji}  ${item.message}`;
      toast.message(title, {
        description: item.detail,
        position: "bottom-right",
        duration: 4000,
        className: debateToastClassName(),
        ...(item.avatar
          ? { icon: makeAvatarIcon(item.avatar, item.alt ?? item.message) }
          : {}),
      });
    };

    startTimerRef.current = window.setTimeout(() => {
      fire();
      intervalRef.current = window.setInterval(fire, intervalMs);
    }, initialDelayMs);

    return () => {
      if (startTimerRef.current !== null) {
        window.clearTimeout(startTimerRef.current);
        startTimerRef.current = null;
      }
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [data, intervalMs, initialDelayMs]);
}
