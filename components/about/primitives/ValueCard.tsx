import { useState } from "react";
import { Fade } from "./Fade";

const VIOLET = "#826BFF";
const DARK_GREY = "#1A1A1A";
const DEEP_PURPLE = "#1E1252";
const SITE_PURPLE_DARK = "#201358";
const SITE_PURPLE_MID = "#36208D";

interface ValueCardProps {
  icon: string;
  title: string;
  description: string;
  delay?: number;
}

export function ValueCard({ icon, title, description, delay = 0 }: ValueCardProps) {
  const [hovered, setHovered] = useState(false);
  return (
    <Fade delay={delay}>
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="rounded-2xl p-8 px-7 h-full transition-all duration-300"
        style={{
          background: hovered
            ? `linear-gradient(135deg, ${SITE_PURPLE_DARK}ee, ${SITE_PURPLE_MID}aa)`
            : `linear-gradient(135deg, ${DARK_GREY}, ${DEEP_PURPLE}88)`,
          border: `1px solid ${hovered ? VIOLET + "88" : VIOLET + "33"}`,
          transform: hovered ? "translateY(-6px)" : "translateY(0)",
          boxShadow: hovered ? `0 12px 40px ${VIOLET}18` : "none",
        }}
      >
        <div className="text-[32px] mb-4">{icon}</div>
        <h4 className="font-author text-xl font-bold text-dld-white mb-3 leading-tight">
          {title}
        </h4>
        <p className="font-dm-sans text-[15px] leading-[1.7] text-dld-white/[0.67] m-0">
          {description}
        </p>
      </div>
    </Fade>
  );
}
