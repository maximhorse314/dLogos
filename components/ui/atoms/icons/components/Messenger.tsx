import React from "react";

export const Messenger: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const clipPathId = React.useId();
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
      viewBox="0 0 192 192"
      {...props}
    >
      <defs>
        <clipPath id={clipPathId}>
          <path fill="#fff" d="M0 0h192v192H0z" />
        </clipPath>
        {!hasColorOverride && (
          <linearGradient
            id={gradientId}
            x1="0"
            x2="192"
            y1="96"
            y2="96"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#947845" />
            <stop offset="0.5" stopColor="#FFCC5F" />
            <stop offset="0.75" stopColor="#E0C995" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
        )}
      </defs>
      <g
        stroke={strokeValue}
        strokeLinejoin="round"
        strokeWidth="12"
        clipPath={`url(#${clipPathId})`}
      >
        <path d="M148.326 43.674c-28.899-28.899-75.753-28.899-104.652 0-25.014 25.014-28.377 63.481-10.087 92.112l-4.336 22.272c-.542 2.784 1.907 5.233 4.691 4.691l22.272-4.336c28.631 18.29 67.098 14.927 92.112-10.087 28.899-28.899 28.899-75.753 0-104.652Z" />
        <path
          strokeLinecap="round"
          d="m131.355 83.272-24.041 24.042-21.92-21.92-24.042 24.041"
        />
      </g>
    </svg>
  );
};

export default Messenger;

