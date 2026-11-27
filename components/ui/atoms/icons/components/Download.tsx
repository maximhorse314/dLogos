import React from "react";

export const Download: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
  // Check if className contains fill-* or text-* classes that would override the gradient
  const className = props.className || "";
  const hasColorOverride = className.includes("fill-") || className.includes("text-") || className.includes("stroke-");
  
  // Use currentColor if a color override is provided, otherwise use the gradient
  const strokeValue = hasColorOverride ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="11"
      height="14"
      fill="none"
      viewBox="0 0 11 14"
      {...props}
    >
      {!hasColorOverride && (
        <defs>
          <linearGradient
            id={gradientId}
            x1="-1.972"
            x2="12.639"
            y1="7"
            y2="7"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#947845" />
            <stop offset="0.4" stopColor="#ffcc5f" />
            <stop offset="0.7" stopColor="#e0c995" />
            <stop offset="0.9" stopColor="#fff" />
          </linearGradient>
        </defs>
      )}
      <path
        stroke={strokeValue}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5.5 10.611V.5m0 10.111L1.214 6.278M5.5 10.61l4.286-4.333M10.5 13.5H.5"
      />
    </svg>
  );
};

export default Download;

