import React from "react";

export const X: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
  // Check if className contains fill-* or text-* classes that would override the gradient
  const className = props.className || "";
  const hasColorOverride = className.includes("fill-") || className.includes("text-");
  
  // Use currentColor if a color override is provided, otherwise use the gradient
  const fillValue = hasColorOverride ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      width="30"
      height="26"
      viewBox="0 0 30 26"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      {!hasColorOverride && (
        <defs>
          <linearGradient
            id={gradientId}
            x1="-8.75"
            x2="35.3125"
            y1="16.4048"
            y2="16.4048"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#947845" />
            <stop offset="0.5" stopColor="#FFCC5F" />
            <stop offset="0.75" stopColor="#E0C995" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M23.7021 0H28.3006L18.2039 11.0332L30 26H20.7431L13.4955 16.9048L5.19827 26H0.5998L11.2962 14.1993L0 0H9.48684L16.0347 8.30849L23.7021 0ZM22.0926 23.4096H24.6418L8.14728 2.49447H5.4082L22.0926 23.4096Z"
        fill={fillValue}
      />
    </svg>
  );
};

