import React from "react";
import { IconProps } from "../Icon";

export const Lightning: React.FC<IconProps> = ({ className }) => {
  const gradientId = React.useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="19"
      height="21"
      fill="none"
      viewBox="0 0 19 21"
      className={className}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M1.503 12.503a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02a1 1 0 0 0 .94 1.35h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02a1 1 0 0 0-.94-1.35z"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="-3.952"
          x2="22.358"
          y1="10.503"
          y2="10.503"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#947845" />
          <stop offset=".4" stopColor="#ffcc5f" />
          <stop offset=".7" stopColor="#e0c995" />
          <stop offset=".9" stopColor="#fff" />
        </linearGradient>
      </defs>
    </svg>
  );
};

