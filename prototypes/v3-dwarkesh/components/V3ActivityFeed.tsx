"use client";

import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import { ChevronUp, Wand2, Lightbulb, HelpCircle, Share2, DollarSign, MessageSquare } from "lucide-react";
import type { V3Activity } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

const POPOVER_WIDTH = 288; // w-72
const POPOVER_GAP = 8;

const ACTIVITY_CONFIG: Record<string, { icon: React.ElementType; badgeBg: string; verb: string; label: string }> = {
  vote: { icon: Wand2, badgeBg: "bg-dld-violet", verb: "voted for", label: "Vote" },
  topic: { icon: Lightbulb, badgeBg: "bg-amber-500", verb: "suggested", label: "Topic" },
  question: { icon: HelpCircle, badgeBg: "bg-cyan-500", verb: "asked", label: "Question" },
  share: { icon: Share2, badgeBg: "bg-green-500", verb: "shared", label: "Share" },
  pledge: { icon: DollarSign, badgeBg: "bg-emerald-500", verb: "pledged", label: "Pledge" },
  comment: { icon: MessageSquare, badgeBg: "bg-orange-500", verb: "commented", label: "Comment" },
};

function activityToShareContext(item: V3Activity): ShareContext {
  switch (item.type) {
    case "vote":
      return { type: "nominee", name: item.target || "", xHandle: "", field: "", voteCount: 0, rank: 0 };
    case "topic":
      return { type: "topic", text: item.detail || item.target || "", topicType: "statement", upvotes: 0, submitter: item.actor.name };
    case "question":
      return { type: "topic", text: item.detail || item.target || "", topicType: "question", upvotes: 0, submitter: item.actor.name };
    case "comment":
      return { type: "commentary", text: item.detail || item.target || "", authorName: item.actor.name, upvotes: 0, tags: [] };
    case "pledge":
      return { type: "podcast" };
    case "share":
    default:
      return { type: "podcast" };
  }
}

function ActivityItem({
  item,
  onHover,
  onShare,
}: {
  item: V3Activity;
  onHover: (item: V3Activity | null, element: HTMLElement | null) => void;
  onShare?: (context: ShareContext) => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const chipRef = useRef<HTMLDivElement>(null);
  const config = ACTIVITY_CONFIG[item.type] || ACTIVITY_CONFIG.vote;
  const Icon = config.icon;
  return (
    <div
      ref={chipRef}
      className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 flex-shrink-0 transition-all duration-200 hover:bg-gray-100 dark:hover:bg-dld-white/[0.08] hover:border-gray-300 dark:hover:border-dld-white/20"
      onMouseEnter={() => { setIsHovered(true); onHover(item, chipRef.current); }}
      onMouseLeave={() => { setIsHovered(false); onHover(null, null); }}
    >
      {/* Avatar with icon badge */}
      <div className="relative flex-shrink-0">
        <HexagonVoterAvatar alt={item.actor.name} initials={item.actor.name.charAt(0)} size="xs" />
        {/* Icon badge overlapping bottom-right */}
        <div className={`absolute -bottom-0.5 -right-1 w-3.5 h-3.5 rounded-full ${config.badgeBg} flex items-center justify-center ring-[1.5px] ring-white dark:ring-[#090909]`}>
          <Icon className="w-2 h-2 text-white" />
        </div>
      </div>

      {/* Content — single line */}
      <span className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">
        <span className="font-medium text-gray-800 dark:text-gray-200">{item.actor.name}</span>
        {" "}{config.verb}
        {item.target && (
          <>
            {" "}<span className="text-gray-700 dark:text-gray-300">{item.target}</span>
          </>
        )}
      </span>

      {/* Time / Share — overlaid so pill size doesn't change */}
      <span className="relative flex-shrink-0 flex items-center">
        <span className={`text-[10px] text-gray-400 dark:text-gray-600 whitespace-nowrap transition-opacity ${isHovered ? "opacity-0" : "opacity-100"}`}>
          {item.createdAt}
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); onShare?.(activityToShareContext(item)); }}
          className={`absolute inset-0 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-dld-violet transition-opacity ${isHovered ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          title="Share"
        >
          <Share2 className="w-3 h-3" />
        </button>
      </span>
    </div>
  );
}

interface V3ActivityFeedProps {
  activities: V3Activity[];
  onShare?: (context: ShareContext) => void;
}

export function V3ActivityFeed({ activities, onShare }: V3ActivityFeedProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const scrollPositionRef = useRef(0);
  const animationRef = useRef<number>(undefined);
  const [hoveredItem, setHoveredItem] = useState<V3Activity | null>(null);
  const [hoveredElement, setHoveredElement] = useState<HTMLElement | null>(null);
  const [popoverStyle, setPopoverStyle] = useState<{ left: number; bottom: number } | null>(null);

  const duplicatedActivities =
    activities.length < 3
      ? activities
      : [...activities, ...activities, ...activities];

  // Smooth continuous scroll via requestAnimationFrame
  useEffect(() => {
    if (activities.length <= 1 || isPaused) return;

    const scrollContainer = scrollRef.current;
    if (!scrollContainer) return;

    let lastTime = 0;
    const speed = 30;

    const animate = (currentTime: number) => {
      if (lastTime === 0) lastTime = currentTime;
      const deltaTime = currentTime - lastTime;
      lastTime = currentTime;

      const singleSetWidth = scrollContainer.scrollWidth / 3;
      scrollPositionRef.current += (speed * deltaTime) / 1000;
      if (scrollPositionRef.current >= singleSetWidth) {
        scrollPositionRef.current -= singleSetWidth;
      }
      scrollContainer.style.transform = `translateX(-${scrollPositionRef.current}px)`;

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [activities.length, isPaused]);

  const handleItemHover = (item: V3Activity | null, element: HTMLElement | null) => {
    setHoveredItem(item);
    setHoveredElement(element);
    setIsPaused(Boolean(item));
  };

  useLayoutEffect(() => {
    if (!hoveredItem || !hoveredElement || !containerRef.current) {
      setPopoverStyle(null);
      return;
    }
    const container = containerRef.current;
    const chip = hoveredElement;
    const containerRect = container.getBoundingClientRect();
    const chipRect = chip.getBoundingClientRect();

    const chipCenterX = chipRect.left - containerRect.left + chipRect.width / 2;
    let left = chipCenterX - POPOVER_WIDTH / 2;
    left = Math.max(0, Math.min(containerRect.width - POPOVER_WIDTH, left));

    const chipTop = chipRect.top - containerRect.top;
    const bottom = containerRect.height - chipTop + POPOVER_GAP;

    setPopoverStyle({ left, bottom });
  }, [hoveredItem, hoveredElement]);

  if (activities.length === 0) return null;

  return (
    <div>
      <div className="relative">
        {/* Hover detail card — positioned over the hovered chip, clamped to container */}
        {hoveredItem && popoverStyle && (() => {
          const hConfig = ACTIVITY_CONFIG[hoveredItem.type] || ACTIVITY_CONFIG.vote;
          const HIcon = hConfig.icon;
          return (
            <div
              className="pointer-events-none absolute z-50"
              style={{ left: popoverStyle.left, bottom: popoverStyle.bottom }}
            >
              <div className="w-72 dark:backdrop-blur-md bg-white dark:shadow-none dark:bg-dld-white/[0.05] p-3.5 rounded-xl shadow-2xl border border-gray-200 dark:border-dld-white/10">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="relative flex-shrink-0">
                      <HexagonVoterAvatar alt={hoveredItem.actor.name} initials={hoveredItem.actor.name.charAt(0)} size="sm" />
                      <div className={`absolute -bottom-0.5 -right-1 w-3.5 h-3.5 rounded-full ${hConfig.badgeBg} flex items-center justify-center ring-[1.5px] ring-white dark:ring-gray-900`}>
                        <HIcon className="w-2 h-2 text-white" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-semibold text-gray-900 dark:text-white truncate block">{hoveredItem.actor.name}</span>
                      <span className="text-[11px] text-gray-500">
                        {hConfig.verb}{hoveredItem.target ? ` ${hoveredItem.target}` : ""}
                      </span>
                    </div>
                    <span className="text-[10px] text-gray-400 dark:text-gray-600 flex-shrink-0">{hoveredItem.createdAt}</span>
                  </div>

                  {(hoveredItem.detail || hoveredItem.target) && (
                    <div className="pt-2 border-t border-gray-100 dark:border-dld-white/5">
                      {hoveredItem.detail && (
                        <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300">
                          {hoveredItem.detail}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Scrolling carousel */}
        <div ref={containerRef} className="relative overflow-hidden">
          {/* Left fade */}
          <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />
          {/* Right fade */}
          <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white dark:from-[#090909] to-transparent z-10 pointer-events-none" />

          <div
            ref={scrollRef}
            className="flex items-center gap-2.5 py-1 px-4"
            style={{ willChange: "transform" }}
          >
            {duplicatedActivities.map((activity, idx) => (
              <ActivityItem
                key={`${activity.id}-${idx}`}
                item={activity}
                onHover={handleItemHover}
                onShare={onShare}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
