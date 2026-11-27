import * as React from "react";

export const DoubleRightArrow: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = `doubleRightArrow-gradient-${Math.random().toString(36).substr(2, 9)}`;
  
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      fill="none"
      viewBox="0 0 24 24"
      {...props}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        d="m6 17 5-5-5-5m7 10 5-5-5-5"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="3.033"
          x2="20.567"
          y1="12"
          y2="12"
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

export default DoubleRightArrow;
