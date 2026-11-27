import React from "react";

export const LinkedIn: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
  // Check if className contains fill-* or text-* classes that would override the gradient
  const className = props.className || "";
  const hasColorOverride = className.includes("fill-") || className.includes("text-");
  
  // Use currentColor if a color override is provided, otherwise use the gradient
  const fillValue = hasColorOverride ? "currentColor" : `url(#${gradientId})`;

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
            <stop offset="0.5" stopColor="#FFCC5F" />
            <stop offset="0.75" stopColor="#E0C995" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
        </defs>
      )}
      <g fill={fillValue}>
        <path d="M6.5 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M5 10a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM11 19h1a1 1 0 0 0 1-1v-4.5c0-1.5 3-2.5 3-.5v5a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-6c0-2-1.5-3-3.5-3S13 10.5 13 10.5V10a1 1 0 0 0-1-1h-1a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1" />
        <path
          fillRule="evenodd"
          d="M20 1a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3zm0 2a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"
          clipRule="evenodd"
        />
      </g>
    </svg>
  );
};

export default LinkedIn;

