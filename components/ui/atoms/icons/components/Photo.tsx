import React from "react";

export const Photo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
  // Check if className contains fill-* or text-* classes that would override the gradient
  const className = props.className || "";
  const hasColorOverride = className.includes("fill-") || className.includes("text-") || className.includes("stroke-");
  
  // Use currentColor if a color override is provided, otherwise use the gradient
  const strokeValue = hasColorOverride ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      {...props}
    >
      {!hasColorOverride && (
        <defs>
          <linearGradient
            id={gradientId}
            x1="0"
            x2="24"
            y1="12"
            y2="12"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#947845" />
            <stop offset="0.4" stopColor="#ffcc5f" />
            <stop offset="0.7" stopColor="#e0c995" />
            <stop offset="0.9" stopColor="#fff" />
          </linearGradient>
        </defs>
      )}
      <g stroke={strokeValue} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5">
        <path d="M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4M6.56 21C12.13 8.9 16.76 6.78 22 14.63" />
        <path d="M18 3H6a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h12a4 4 0 0 0 4-4V7a4 4 0 0 0-4-4" />
      </g>
    </svg>
  );
};

export default Photo;

