import * as React from "react";

export const Check: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const id = React.useId();
  const clipPathId = `check-clip-${id}`;
  const gradientId = `check-gradient-${id}`;
  
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      fill="none"
      viewBox="0 0 24 24"
      {...props}
    >
      <g clipPath={`url(#${clipPathId})`}>
        <path
          fill={`url(#${gradientId})`}
          d="M9.197 11.47a.75.75 0 0 0-1.06 1.06l.53-.53zm1.97 3.03-.53.53a.75.75 0 0 0 1.06 0zm5.53-4.47a.75.75 0 1 0-1.06-1.06l.53.53zM8.667 12l-.53.53 2.5 2.5.53-.53.53-.53-2.5-2.5zm2.5 2.5.53.53 5-5-.53-.53-.53-.53-5 5zM22 12h-.75A9.25 9.25 0 0 1 12 21.25v1.5c5.937 0 10.75-4.813 10.75-10.75zM12 22v-.75A9.25 9.25 0 0 1 2.75 12h-1.5c0 5.937 4.813 10.75 10.75 10.75zM2 12h.75A9.25 9.25 0 0 1 12 2.75v-1.5C6.063 1.25 1.25 6.063 1.25 12zM12 2v.75A9.25 9.25 0 0 1 21.25 12h1.5c0-5.937-4.813-10.75-10.75-10.75z"
        />
      </g>
      <defs>
        <linearGradient
          id={gradientId}
          x1="-2.944"
          x2="26.278"
          y1="12"
          y2="12"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#947845" />
          <stop offset=".4" stopColor="#ffcc5f" />
          <stop offset=".7" stopColor="#e0c995" />
          <stop offset=".9" stopColor="#fff" />
        </linearGradient>
        <clipPath id={clipPathId}>
          <path fill="#fff" d="M0 0h24v24H0z" />
        </clipPath>
      </defs>
    </svg>
  );
};

export default Check;
