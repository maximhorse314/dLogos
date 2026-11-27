import * as React from "react";

export const Growth: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const id = React.useId();
  const gradientId = `growth-gradient-${id}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      fill="none"
      viewBox="0 0 38 35"
      {...props}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        d="M18.75 26.83v6.92m7.2-13.839V33.75m7.2-19.693V33.75m3.6-33L21.187 16.601a.9.9 0 0 1-.637.27.89.89 0 0 1-.637-.27l-5.926-6.035a.89.89 0 0 0-1.272 0L.75 22.75m36-22v6.417m0-6.417h-7.2M4.35 30.557v3.193m7.2-9.048v9.048"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="-8.15"
          x2="44.45"
          y1="17.25"
          y2="17.25"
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

export default Growth;

