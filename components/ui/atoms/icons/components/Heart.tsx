import React from "react";

export const Heart: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="21"
      height="19"
      fill="none"
      viewBox="0 0 21 19"
      {...props}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M.5 6.016a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 20.5 6.016c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .02L3.5 11.515c-1.5-1.5-3-3.2-3-5.5"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="-11"
          x2="25.5"
          y1="8.516"
          y2="8.516"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#947845" />
          <stop offset=".5" stopColor="#ffcc5f" />
          <stop offset=".75" stopColor="#e0c995" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
      </defs>
    </svg>
  );
};

export default Heart;

