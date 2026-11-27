"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import type { EntityMention } from "./types";

const TYPE_LABEL: Record<EntityMention["type"], string> = {
  speaker: "Speaker",
  podcast: "Podcast",
  org: "Organization",
  paper: "Paper",
};

// All detected entities underline in the brand violet, consistent with the
// system's link treatment; the hover card carries the dLogos detail + CTA.
const TOKEN_CLASS = "cursor-pointer font-semibold text-dld-violet underline decoration-dld-violet/40 decoration-dotted underline-offset-2 dark:text-dld-violetLight sm:cursor-help";

/** Underlined entity token. Desktop: hover card. Mobile: tappable link. */
export function EntityToken({ entity }: { entity: EntityMention }) {
  const Tag: React.ElementType = entity.href ? "a" : "span";
  const linkProps: Record<string, string> = entity.href
    ? { href: entity.href, target: "_blank", rel: "noopener noreferrer" }
    : {};
  return (
    <Tag {...linkProps} className="group/entity relative inline-block">
      <span className={TOKEN_CLASS}>{entity.label}</span>
      <span className="pointer-events-none invisible absolute left-1/2 top-full z-40 mt-1.5 hidden w-[min(16rem,calc(100vw-2rem))] -translate-x-1/2 opacity-0 transition group-hover/entity:visible group-hover/entity:opacity-100 sm:block">
        <span className="block rounded-xl border border-gray-200 bg-white p-3 text-left shadow-2xl dark:border-dld-white/10 dark:bg-[#0d0718]">
          <span className="flex items-center gap-2">
            {entity.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={entity.image} alt="" className="h-8 w-8 flex-shrink-0 rounded-full object-cover" />
            ) : (
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-dld-violet/10 text-[10px] font-bold text-dld-violet">{entity.label.slice(0, 2)}</span>
            )}
            <span className="min-w-0">
              <span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-gray-400">{TYPE_LABEL[entity.type]} · detected</span>
              <span className="block truncate text-sm font-bold text-gray-900 dark:text-white">{entity.label}</span>
            </span>
          </span>
          <span className="mt-2 block text-xs leading-snug text-gray-600 dark:text-gray-300">{entity.blurb}</span>
          {entity.meta && <span className="mt-1 block text-[10px] text-gray-400">{entity.meta}</span>}
          {entity.cta && (
            <span className="mt-2 flex items-center justify-between rounded-lg bg-dld-violet px-2.5 py-1.5 text-[11px] font-semibold text-white">
              {entity.cta}
              <ArrowUpRight className="h-3 w-3" />
            </span>
          )}
        </span>
      </span>
    </Tag>
  );
}

/** Render a transcript text string, wrapping any entity labels in EntityToken. */
export function renderWithEntities(text: string, entities?: EntityMention[]): React.ReactNode {
  if (!entities || entities.length === 0) return text;
  const sorted = [...entities].sort((a, b) => b.label.length - a.label.length);
  const escaped = sorted.map((e) => e.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "g");
  const parts = text.split(re);
  return parts.map((part, i) => {
    const match = sorted.find((e) => e.label === part);
    if (match) return <EntityToken key={i} entity={match} />;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}
