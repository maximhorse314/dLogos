"use client";

import React from "react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { GatheringData } from "./types";

interface SimulatedActivity {
  emoji: string;
  message: string;
  detail?: string;
  avatar?: string;
  alt?: string;
}

function buildPool(data: GatheringData): SimulatedActivity[] {
  const fans = [
    { name: "Mira O.", avatar: "https://randomuser.me/api/portraits/women/12.jpg", from: "Seoul" },
    { name: "Theo R.", avatar: "https://randomuser.me/api/portraits/men/41.jpg", from: "San Francisco" },
    { name: "Ada K.", avatar: "https://randomuser.me/api/portraits/women/63.jpg", from: "Nairobi" },
    { name: "Leo G.", avatar: "https://randomuser.me/api/portraits/men/72.jpg", from: "Melbourne" },
  ];

  const pool: SimulatedActivity[] = [];
  let seat = data.seatsClaimed + 10;
  for (const fan of fans) {
    pool.push({
      emoji: "🎫",
      message: `${fan.name} claimed seat #${seat}`,
      detail: `Traveling from ${fan.from}.`,
      avatar: fan.avatar,
      alt: fan.name,
    });
    seat += 1;
  }
  pool.push({
    emoji: "📡",
    message: "The livestream list just passed 2,400",
    detail: "Watching from 40 countries.",
  });
  pool.push({
    emoji: "🎓",
    message: "Another student seat was sponsored",
    detail: "30 seats are held for students and young organizers.",
  });
  const topTopic = data.topics[0];
  if (topTopic) {
    pool.push({
      emoji: "💡",
      message: "The top question is pulling ahead",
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

/** Bottom-right sonner toasts simulating live RSVP activity. */
export function useActivityToaster(
  data: GatheringData,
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
