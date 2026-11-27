"use client";

import { DollarSign, HelpCircle, Lightbulb, MessageSquare, Share2, Wand2, Zap } from "lucide-react";
import styles from "./ActivityFeed.module.css";
import avatarStyles from "../../primitives/avatars.module.css";
import { HexagonVoterAvatar } from "../../primitives/avatars";

const ICONS = { vote: Wand2, topic: Lightbulb, question: HelpCircle, share: Share2, pledge: DollarSign, comment: MessageSquare, boost: Zap };

/** What one hover card shows — built on the server (`PulseSection`). */
export interface FeedCardData {
  name: string;
  initial: string;
  /** The actor's stored avatar (the avatar resolves and proxies it), or null for the initials. */
  image?: string | null;
  /** On the live band: the band's own card look. */
  live?: boolean;
  variant: "teal" | "gold" | "blue";
  icon: keyof typeof ICONS;
  badgeBg: string;
  verb: string;
  time: string;
  money: { text: string; isBoost: boolean } | null;
  detail: string | null;
  showDetail: boolean;
}

/** The original's hover card (`V3ActivityFeed`), same markup and classes as
 *  the server copy it replaces. Without an image the hexagon is the
 *  `HexagonVoterAvatar` "sm" initials state inline. */
export default function FeedHoverCard({ card }: { card: FeedCardData }) {
  const Icon = ICONS[card.icon];
  return (
    <div className={styles.popover}>
      <div className={card.live ? styles.cardLive : styles.card}>
        <div className="space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="relative flex-shrink-0">
              {card.image ? (
                <HexagonVoterAvatar src={card.image} initials={card.initial} size="sm" variant={card.variant} />
              ) : (
                <div className={`${avatarStyles.hexRoot} w-8 h-8`}>
                  <div className={avatarStyles.hexMask}>
                    <div className={`${avatarStyles.hexFill} text-[10px]`}>{card.initial}</div>
                  </div>
                  <svg className={avatarStyles.hexRing} viewBox="0 0 182 200" aria-hidden>
                    <use href={`#hex-ring-${card.variant}`} />
                  </svg>
                </div>
              )}
              <div className={`${styles.cardBadge} ${card.badgeBg}`}>
                <Icon className={styles.badgeIcon} />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <span className={styles.cardName}>{card.name}</span>
              <span className={styles.cardVerb}>{card.verb}</span>
            </div>
            <span className={styles.cardTime}>{card.time}</span>
          </div>

          {card.money && (
            <div className="flex items-center gap-1.5">
              <span className={card.money.isBoost ? styles.moneyBoost : styles.moneyPledge}>{card.money.text}</span>
            </div>
          )}

          {card.showDetail && (
            <div className={styles.detail}>{card.detail && <p className={styles.detailText}>{card.detail}</p>}</div>
          )}
        </div>
      </div>
    </div>
  );
}
