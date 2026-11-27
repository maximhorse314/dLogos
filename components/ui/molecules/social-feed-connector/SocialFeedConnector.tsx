import React from "react";
import { cn } from "@/utils/utils";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { SocialFeedConnectorProps } from "./SocialFeedConnector.types";

export const SocialFeedConnector: React.FC<SocialFeedConnectorProps> = ({
  socialIcons,
  className,
}) => {
  // Circle positions: (0,0), (92,0), (184,0), (276,0), (368,0), (460,0)
  // Each circle is 60x60, so center is at (x + 30, 30)
  const circlePositions = [
    { x: 0, y: 0 },   // X
    { x: 92, y: 0 },  // TikTok
    { x: 184, y: 0 }, // Discord
    { x: 276, y: 0 }, // Instagram
    { x: 368, y: 0 }, // Reddit
    { x: 460, y: 0 }, // YouTube
  ];

  return (
    <div className={cn("relative w-full", className)} style={{ aspectRatio: "520/140" }}>
      {/* SVG Background with connection lines, circles, and icons */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="100%"
        height="100%"
        viewBox="0 0 520 140"
        fill="none"
        preserveAspectRatio="none"
        className="absolute inset-0"
      >
        {/* Connection Lines */}
        <path
          stroke="#4e4e4e"
          d="M121.5 30v30.247c0 13.254 10.745 24 24 24h65.7M398 30v30.247c0 13.254-10.745 24-24 24h-69.4m-93.4 0H49c-13.255 0-24-10.746-24-24V30m186.2 54.247h47.717m-47.717 0h93.4M258.917 140V84.247M495 36.53v23.717c0 13.254-10.745 24-24 24H304.6m-45.683 0H304.6M259 71.211h-24.283c-11.636 0-20.992-9.578-20.719-21.211V39.5M261 71.211h24.283c11.636 0 20.992-9.578 20.719-21.211V39.5"
        />

        {/* Icon Background Circles */}
        <rect width="60" height="60" x="0" y="0" fill="#3c3c3c" rx="30" />
        <rect width="60" height="60" x="92" y="0" fill="#3c3c3c" rx="30" />
        <rect width="60" height="60" x="184" y="0" fill="#3c3c3c" rx="30" />
        <rect width="60" height="60" x="276" y="0" fill="#3c3c3c" rx="30" />
        <rect width="60" height="60" x="368" y="0" fill="#3c3c3c" rx="30" />
        <rect width="60" height="60" x="460" y="0" fill="#3c3c3c" rx="30" />

        {/* Social Icons embedded in SVG using foreignObject */}
        {socialIcons.slice(0, 6).map((icon, index) => {
          const pos = circlePositions[index];
          if (!pos) return null;
          
          // Center the icon in the 60x60 circle
          const iconX = pos.x + 30;
          const iconY = 30;
          const iconSize = 32; // 32px icon in 60px circle
          
          return (
            <foreignObject
              key={index}
              x={iconX - iconSize / 2}
              y={iconY - iconSize / 2}
              width={iconSize}
              height={iconSize}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon variant={icon.variant} className="w-8 h-8" />
              </div>
            </foreignObject>
          );
        })}
      </svg>
    </div>
  );
};

export default SocialFeedConnector;
