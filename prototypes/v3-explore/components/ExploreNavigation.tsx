"use client";

import React from "react";
import Link from "next/link";
import { Users, Mic, Hash, Radio } from "lucide-react";
import { toast } from "sonner";

interface NavCard {
  title: string;
  description: string;
  icon: React.ElementType;
  href?: string;
  comingSoon?: boolean;
}

const NAV_CARDS: NavCard[] = [
  {
    title: "Speakers",
    description: "Browse nominated guests across all podcasts",
    icon: Users,
    href: "/speakers",
  },
  {
    title: "Podcasts",
    description: "Explore podcasts where fans shape the conversation",
    icon: Mic,
    href: "/podcasts",
  },
  {
    title: "Topics",
    description: "Questions and topics fans want discussed",
    icon: Hash,
    comingSoon: true,
  },
  {
    title: "Episodes",
    description: "Browse episodes shaped by fan input",
    icon: Radio,
    comingSoon: true,
  },
];

export function ExploreNavigation() {
  const handleComingSoon = (title: string) => {
    toast("Coming soon!", {
      description: `${title} browsing is coming soon. Stay tuned!`,
    });
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {NAV_CARDS.map((card) => {
        const Icon = card.icon;

        const content = (
          <div className="group flex flex-col items-center text-center gap-3 p-5 sm:p-6 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 transition-all duration-200 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] hover:border-dld-violet/40 hover:shadow-md hover:shadow-dld-violet/5 dark:hover:shadow-none cursor-pointer">
            {/* Icon */}
            <div className="w-12 h-12 rounded-xl bg-gray-100 dark:bg-dld-white/5 border border-gray-200 dark:border-dld-white/10 flex items-center justify-center group-hover:bg-dld-violet/10 group-hover:border-dld-violet/30 transition-all duration-200">
              <Icon className="w-5.5 h-5.5 text-gray-500 group-hover:text-dld-violet transition-colors" />
            </div>

            {/* Title */}
            <h3 className="font-semibold text-sm text-gray-900 dark:text-white group-hover:text-dld-violet transition-colors">
              {card.title}
            </h3>

            {/* Description */}
            <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
              {card.description}
            </p>

            {/* Coming soon indicator */}
            {card.comingSoon && (
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-gray-100 dark:bg-dld-white/5 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-dld-white/10">
                Coming soon
              </span>
            )}
          </div>
        );

        if (card.href && !card.comingSoon) {
          return (
            <Link key={card.title} href={card.href}>
              {content}
            </Link>
          );
        }

        return (
          <div
            key={card.title}
            onClick={() => handleComingSoon(card.title)}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}
