import * as React from "react";

export const EarOff: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      fill="none"
      viewBox="0 0 31 31"
      {...props}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.5 25.252a5.247 5.247 0 0 0 5.25 5.248 5.25 5.25 0 0 0 4.85-3.24c.264-.637.4-1.32.4-2.009 0-2.354 1.38-3.778 3.06-5.188M6.5 10.256c0-1.125.195-2.204.54-3.21m3.66-4.813A9.752 9.752 0 0 1 26 10.256c0 2.444-.66 4.214-1.635 5.638M16.25 6.507A3.75 3.75 0 0 1 20 10.256m-7.5 6.748a3 3 0 0 0 2.73-1.77M.5.51l30 29.991"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="-6.917"
          x2="36.917"
          y1="15.5"
          y2="15.5"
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

export default EarOff;

