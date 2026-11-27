"use client";

import React from "react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { estimateBoostReach } from "@/lib/boost/constants";
import type { ConversationData } from "./types";

interface SimulatedActivity {
  emoji: string;
  message: string;
  detail?: string;
  /** Optional avatar URL — replaces the emoji in the toast leading slot. */
  avatar?: string;
  alt?: string;
}

function buildPool(data: ConversationData): SimulatedActivity[] {
  const pairing = `${data.speakerA.shortName} × ${data.speakerB.shortName}`;

  // Fake fans paired with stable randomuser.me avatars so each face is
  // consistent and the browser caches the image bytes.
  const fans = [
    { name: "Mira O.", avatar: "https://randomuser.me/api/portraits/women/12.jpg" },
    { name: "Theo R.", avatar: "https://randomuser.me/api/portraits/men/41.jpg" },
    { name: "Ada K.", avatar: "https://randomuser.me/api/portraits/women/63.jpg" },
    { name: "Sam P.", avatar: "https://randomuser.me/api/portraits/men/27.jpg" },
    { name: "Iris V.", avatar: "https://randomuser.me/api/portraits/women/85.jpg" },
    { name: "Leo G.", avatar: "https://randomuser.me/api/portraits/men/72.jpg" },
  ];

  const pool: SimulatedActivity[] = [];
  for (const fan of fans) {
    pool.push({
      emoji: "🗳",
      message: `${fan.name} voted for ${pairing}`,
      detail: "One more voice on the wall.",
      avatar: fan.avatar,
      alt: fan.name,
    });
  }
  for (const venue of data.venues.slice(0, 3)) {
    pool.push({
      emoji: "📣",
      message: `Someone called for ${venue.name}`,
      detail: "“Make it here” votes decide the room.",
    });
  }
  const boosts = [
    { name: "Quentin N.", avatar: "https://randomuser.me/api/portraits/men/56.jpg", usd: 250 },
    { name: "Ravi I.", avatar: "https://randomuser.me/api/portraits/men/91.jpg", usd: 50 },
  ];
  for (const b of boosts) {
    pool.push({
      emoji: "⚡",
      message: `${b.name} boosted $${b.usd}`,
      detail: `Reaching ~${estimateBoostReach(b.usd).toLocaleString()} more people.`,
      avatar: b.avatar,
      alt: b.name,
    });
  }
  const topTopic = data.topics[0];
  if (topTopic) {
    pool.push({
      emoji: "💡",
      message: "Top question is pulling ahead",
      detail: topTopic.text,
    });
  }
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
 * Periodically fires bottom-right sonner toasts simulating real-time activity
 * on the nomination — same rhythm as the debate prototype's toaster.
 */
export function useActivityToaster(
  data: ConversationData,
  opts?: { intervalMs?: number; initialDelayMs?: number }
) {
  const intervalMs = opts?.intervalMs ?? 11000;
  const initialDelayMs = opts?.initialDelayMs ?? 5000;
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
        ...(item.avatar ? { icon: makeAvatarIcon(item.avatar, item.alt ?? item.message) } : {}),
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
