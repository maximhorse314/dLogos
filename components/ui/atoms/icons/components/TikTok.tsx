import React from "react";

export const TikTok: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="27"
      fill="none"
      viewBox="0 0 24 27"
      {...props}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="-5.933"
          x2="29.133"
          y1="13.5"
          y2="13.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#947845" />
          <stop offset=".4" stopColor="#ffcc5f" />
          <stop offset=".7" stopColor="#e0c995" />
          <stop offset=".9" stopColor="#fff" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradientId})`}
        d="M12.605.023C14.113 0 15.609.012 17.105 0a6.9 6.9 0 0 0 2.016 4.694l-.002-.002a8.17 8.17 0 0 0 4.855 2.013l.026.001v4.535a12.5 12.5 0 0 1-4.91-1.123l.076.03a14 14 0 0 1-1.913-1.076l.047.03c-.01 3.286.011 6.572-.023 9.846a8.44 8.44 0 0 1-1.572 4.46l.019-.028a8.63 8.63 0 0 1-6.79 3.612h-.012a8.498 8.498 0 0 1-4.733-1.18l.036.021C1.915 24.474.322 22.15.027 19.446l-.003-.037a20 20 0 0 1-.011-1.677C.464 13.429 4.152 10.1 8.634 10.1q.757 0 1.478.123l-.052-.008c.023 1.665-.046 3.33-.046 4.996a4 4 0 0 0-1.308-.218c-1.72 0-3.184 1.075-3.725 2.576l-.009.027a4.3 4.3 0 0 0-.193 1.284q0 .28.034.55l-.002-.022c.306 1.842 1.922 3.232 3.87 3.232q.084 0 .166-.003H8.84a3.88 3.88 0 0 0 3.178-1.796l.01-.016a2.54 2.54 0 0 0 .47-1.18l.001-.013c.115-2.014.07-4.017.08-6.031.011-4.535-.01-9.058.023-13.581z"
      />
    </svg>
  );
};

