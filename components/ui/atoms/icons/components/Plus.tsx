import * as React from "react";

export const Plus: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();
  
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
        fill={`url(#${gradientId})`}
        d="M11 13H6a1 1 0 1 1 0-2h5V6a1 1 0 1 1 2 0v5h5a1 1 0 1 1 0 2h-5v5a1 1 0 1 1-2 0z"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="1.539"
          x2="21.994"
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

export default Plus;