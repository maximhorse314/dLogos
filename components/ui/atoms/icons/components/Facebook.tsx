import React from "react";

export const Facebook: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
  // Check if className contains fill-* or text-* classes that would override the gradient
  const className = props.className || "";
  const hasColorOverride = className.includes("fill-") || className.includes("text-");
  
  // Use currentColor if a color override is provided, otherwise use the gradient
  const fillValue = hasColorOverride ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-5 0 20 20"
      fill="none"
      {...props}
    >
      {!hasColorOverride && (
        <defs>
          <linearGradient
            id={gradientId}
            x1="-5"
            x2="15"
            y1="10"
            y2="10"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#947845" />
            <stop offset="0.5" stopColor="#FFCC5F" />
            <stop offset="0.75" stopColor="#E0C995" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
        </defs>
      )}
      <title>facebook</title>
      <path
        fill={fillValue}
        fillRule="evenodd"
        d="M6.821 20v-9h2.733L10 7H6.821V5.052C6.821 4.022 6.848 3 8.287 3h1.458V.14c0-.043-1.253-.14-2.52-.14C4.58 0 2.924 1.657 2.924 4.7V7H0v4h2.923v9z"
      />
    </svg>
  );
};

export default Facebook;

