import * as React from "react";

export const Dialogue: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const id = React.useId();
  const gradientId = `dialogue-gradient-${id}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      fill="none"
      viewBox="0 0 39 49"
      {...props}
    >
      <path
        stroke={`url(#${gradientId})`}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        d="M35.827 27.464a18.5 18.5 0 1 0-33.242-.182 3.7 3.7 0 0 1 .174 2.159l-1.97 6.086a1.85 1.85 0 0 0 2.286 2.161l6.314-1.846a3.7 3.7 0 0 1 2.033.17c.918.429 1.364.467 2.328.738m22.81 4.21a2.4 2.4 0 0 0-.113 1.4l1.278 3.948a1.2 1.2 0 0 1-1.483 1.402l-4.096-1.198a2.4 2.4 0 0 0-1.318.11 12 12 0 1 1 5.732-5.662"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="-8.397"
          x2="45.664"
          y1="24.25"
          y2="24.25"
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

export default Dialogue;

