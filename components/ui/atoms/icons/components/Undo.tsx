import React from "react";

export const Undo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
  // Check if className contains fill-* or text-* classes that would override the gradient
  const className = props.className || "";
  const hasColorOverride = className.includes("fill-") || className.includes("text-") || className.includes("stroke-");
  
  // Use currentColor if a color override is provided, otherwise use the gradient
  const strokeValue = hasColorOverride ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="19"
      height="19"
      fill="none"
      viewBox="0 0 19 19"
      {...props}
    >
      {!hasColorOverride && (
        <defs>
          <linearGradient
            id={gradientId}
            x1="0"
            x2="19"
            y1="9.5"
            y2="9.5"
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
        strokeOpacity={hasColorOverride ? undefined : 0.8}
        d="M.5 9.5a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L.5 5.5m0 0v-5m0 5h5"
      />
    </svg>
  );
};

export default Undo;

