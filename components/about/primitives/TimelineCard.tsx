import { useState } from "react";
import { Fade } from "./Fade";
import { GoldText } from "./GoldText";

const VIOLET = "#826BFF";
const DARK_GREY = "#1A1A1A";
const DEEP_PURPLE = "#1E1252";
const SITE_PURPLE_DARK = "#201358";
const SITE_PURPLE_MID = "#36208D";

interface TimelineCardProps {
  era: string;
  insight: string;
  isLast?: boolean;
  delay?: number;
  accentColor?: string | null;
}

export function TimelineCard({ era, insight, isLast = false, delay = 0, accentColor = null }: TimelineCardProps) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Fade delay={delay}>
      <div className="flex items-start gap-5" style={{ marginBottom: isLast ? 0 : 8 }}>
        <div className="flex flex-col items-center flex-shrink-0 pt-[18px]">
          <div
            className="rounded-full transition-all duration-300"
            style={{
              width: expanded ? 14 : 10,
              height: expanded ? 14 : 10,
              background: accentColor || "linear-gradient(135deg, #FFCC5F, #E0C895)",
              boxShadow: expanded
                ? `0 0 16px ${accentColor || "#FFCC5F"}66`
                : `0 0 8px #FFCC5F33`,
            }}
          />
          {!isLast && (
            <div className="w-0.5 flex-grow min-h-[20px] mt-1 bg-dld-violet/[0.13]" />
          )}
        </div>
        <div
          onClick={() => setExpanded(!expanded)}
          className="flex-1 rounded-[14px] p-4 px-5 mb-3 cursor-pointer select-none transition-all duration-300"
          style={{
            background: expanded
              ? `linear-gradient(135deg, ${SITE_PURPLE_DARK}cc, ${SITE_PURPLE_MID}55)`
              : `linear-gradient(135deg, ${DARK_GREY}cc, ${DEEP_PURPLE}44)`,
            border: `1px solid ${expanded ? VIOLET + "44" : VIOLET + "18"}`,
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <GoldText className="font-mono text-xs font-bold tracking-wider uppercase">
              {era}
            </GoldText>
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              className="flex-shrink-0 transition-transform duration-300"
              style={{ transform: expanded ? "rotate(180deg)" : "rotate(0)" }}
            >
              <path d="M4 6l4 4 4-4" stroke={VIOLET} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div
            className="overflow-hidden transition-all duration-400"
            style={{
              maxHeight: expanded ? 400 : 0,
              opacity: expanded ? 1 : 0,
              transition: "max-height 0.4s ease, opacity 0.3s ease 0.05s",
            }}
          >
            <p className="font-dm-sans text-[15px] leading-[1.7] text-dld-white/[0.73] mt-3 mb-0">
              {insight}
            </p>
          </div>
        </div>
      </div>
    </Fade>
  );
}
