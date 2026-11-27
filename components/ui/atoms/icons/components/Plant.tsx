import React from "react";
import { IconProps } from "../Icon";

export const Plant: React.FC<IconProps> = ({ className }) => {
  const gradientId = React.useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="17"
      height="19"
      fill="none"
      viewBox="0 0 17 19"
      className={className}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M10.5 7.036V4.5a4 4 0 0 1 4-4H16a.5.5 0 0 1 .5.5v1.5a4 4 0 0 1-4 4 4 4 0 0 0-4 4m0 0c0 2 1 3 1 5a5 5 0 0 1-1 3m0-8a5 5 0 0 0-8-4 5 5 0 0 0 8 4m-7 8h14"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="-3.456"
          x2="19.922"
          y1="9.5"
          y2="9.5"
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

